package com.moodcompanion.beta;

import android.Manifest;
import android.content.*;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.*;
import android.speech.*;
import android.speech.tts.*;
import android.view.*;
import android.widget.*;
import androidx.activity.ComponentActivity;
import androidx.camera.core.*;
import androidx.camera.lifecycle.ProcessCameraProvider;
import androidx.camera.view.PreviewView;
import androidx.core.content.ContextCompat;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicBoolean;

public final class MainActivity extends ComponentActivity {
    private static final int INK=0xff182a39, TEAL=0xff246a69, PAPER=0xfff1f4f8;
    private final ExecutorService cameraThread=Executors.newSingleThreadExecutor(), networkThread=Executors.newSingleThreadExecutor();
    private final Handler ui=new Handler(Looper.getMainLooper());
    private final AtomicBoolean cameraActive=new AtomicBoolean();
    private volatile int cameraGeneration;
    private int requestGeneration, voiceGeneration, followups, pendingPermission;
    private volatile long lastFrame;
    private ExpressionEngine engine;
    private ProcessCameraProvider provider;
    private PreviewView preview;
    private TextView current,snapshotLabel,faceDetails,status,assistant;
    private LinearLayout root,results;
    private Button cameraButton,voiceButton;
    private Spinner manual,mode,region;
    private EditText phrase, question,token;
    private CheckBox online,speak,wake,followup;
    private TextToSpeech tts;
    private boolean ttsReady, voiceActive, waitingWake, foreground, speaking;
    private SpeechRecognizer recognizer;
    private String live="Uncertain", snapshot="Uncertain", activeType="movie";
    private List<Catalogue.Pick> shown=List.of();
    private final ArrayList<String> saved=new ArrayList<>();
    private final Runnable voiceDeadline=()->stopVoice("Listening window ended");
    private final Runnable restartVoice=()->{if(voiceActive&&foreground&&!speaking)listenOnce();};

    @Override public void onCreate(Bundle state) {
        super.onCreate(state); getWindow().setStatusBarColor(PAPER);getWindow().setNavigationBarColor(PAPER);
        ScrollView scroll=new ScrollView(this); root=new LinearLayout(this);root.setOrientation(LinearLayout.VERTICAL);root.setPadding(dp(18),dp(18),dp(18),dp(24));root.setBackgroundColor(PAPER);
        scroll.addView(root);setContentView(scroll);
        root.setOnApplyWindowInsetsListener((v,insets)->{root.setPadding(dp(18),dp(18)+insets.getSystemWindowInsetTop(),dp(18),dp(24)+insets.getSystemWindowInsetBottom());return insets;});
        text(root,"MOOD COMPANION",13,TEAL,true);text(root,"Your mood, your choices.",30,INK,true);
        text(root,"Android beta · expression estimates are not a reliable measure of feelings. Confirm your mood manually.",14,INK,false);
        LinearLayout moodCard=card("Live monitor");
        current=text(moodCard,"Current expression: Uncertain",20,INK,true);
        preview=new PreviewView(this);preview.setScaleType(PreviewView.ScaleType.FIT_CENTER);preview.setBackgroundColor(0xff24333c);moodCard.addView(preview,new LinearLayout.LayoutParams(-1,dp(220)));preview.setVisibility(View.GONE);
        faceDetails=text(moodCard,"Camera off · no images saved or uploaded.",13,INK,false);
        cameraButton=button(moodCard,"Enable front camera",v->{if(cameraActive.get())stopCamera();else requestCamera();});
        text(moodCard,"Recommendation mood",15,INK,true);
        manual=spinner(moodCard,new String[]{"Auto","Happy","Sad","Angry","Fearful","Surprised","Disgusted","Neutral"});
        snapshotLabel=text(moodCard,"Snapshot: Uncertain",14,TEAL,true);
        button(moodCard,"Capture current mood",v->capture());
        LinearLayout discover=card("Discover");
        online=check(discover,"Fetch online catalogue results",false);
        text(discover,"Online requests send a genre search and selected region only. Your camera stays on-device.",13,INK,false);
        mode=spinner(discover,new String[]{"Match","Change","Surprise"});
        region=spinner(discover,new String[]{"IN","US","GB","CA","AU"});
        token=new EditText(this);token.setSingleLine(true);token.setHint("Optional TMDB read token (session only)");token.setInputType(129);discover.addView(token);
        text(discover,"Leave blank to use the Apple catalogue. The optional TMDB token is not saved or included in the APK.",13,INK,false);
        LinearLayout categories=new LinearLayout(this);discover.addView(categories);
        for(String[] pair:new String[][]{{"Movies","movie"},{"TV","tv"},{"Music","music"}}){
            Button b=button(categories,pair[0],v->load(pair[1]));b.setLayoutParams(new LinearLayout.LayoutParams(0,dp(52),1));
        }
        status=text(discover,"Choose a category.",14,INK,false);
        results=new LinearLayout(this);results.setOrientation(LinearLayout.VERTICAL);discover.addView(results);
        LinearLayout voice=card("Assistant");
        assistant=text(voice,"Ask for music, movies, TV, current mood, or say save followed by a result number.",15,INK,false);
        question=new EditText(this);question.setHint("Type a command");question.setSingleLine(true);voice.addView(question);
        button(voice,"Send",v->{stopVoice("Idle");command(question.getText().toString(),false);question.setText("");});
        speak=check(voice,"Read answers aloud using a local Android voice",false);
        wake=check(voice,"Require wake phrase in foreground voice session",false);
        phrase=new EditText(this);phrase.setSingleLine(true);phrase.setText("Hey Miku");phrase.setHint("Custom wake phrase");voice.addView(phrase);
        followup=check(voice,"Allow up to five follow-up replies",false);
        text(voice,"Voice uses Android's on-device recognizer if installed. Sessions are bounded to 15 seconds per utterance. The microphone stops while speaking and when leaving the app.",13,INK,false);
        voiceButton=button(voice,"Start voice session",v->{if(voiceActive||speaking)stopVoice("Voice stopped");else requestMic();});
        button(voice,"Dictate message",v->{if(checkSelfPermission(Manifest.permission.RECORD_AUDIO)!=PackageManager.PERMISSION_GRANTED){assistant.setText("Grant microphone permission using Start voice session first.");return;}startDictation();});
        LinearLayout storage=card("Saved & journal");
        button(storage,"View saved titles",v->new android.app.AlertDialog.Builder(this).setTitle("Saved locally").setMessage(saved.isEmpty()?"Nothing saved yet":String.join("\n",saved)).setPositiveButton("Close",null).show());
        EditText note=new EditText(this);note.setHint("Optional private journal note");storage.addView(note);
        button(storage,"Save mood check-in",v->{String entry=new java.util.Date()+" · "+selectedMood()+" · "+note.getText();String old=getPreferences(MODE_PRIVATE).getString("journal","");getPreferences(MODE_PRIVATE).edit().putString("journal",old+entry+"\n").apply();note.setText("");assistant.setText("Check-in saved on this phone.");});
        button(storage,"View journal",v->new android.app.AlertDialog.Builder(this).setTitle("Local journal").setMessage(getPreferences(MODE_PRIVATE).getString("journal","No check-ins yet.")).setPositiveButton("Close",null).show());
        button(storage,"Erase saved data",v->new android.app.AlertDialog.Builder(this).setMessage("Delete saved titles and journal entries?").setNegativeButton("Cancel",null).setPositiveButton("Erase",(d,w)->{getPreferences(MODE_PRIVATE).edit().clear().apply();saved.clear();}).show());
        saved.addAll(getPreferences(MODE_PRIVATE).getStringSet("saved",Set.of()));
        button(root,"Model and provider notices",v->new android.app.AlertDialog.Builder(this).setTitle("Notices").setMessage("OpenCV Zoo YuNet (MIT) and MobileFaceNet (Apache 2.0); full licences and NOTICE.md are bundled in the APK assets. Online data: Apple iTunes Search or TMDB, watch listings via JustWatch. This app is not endorsed by these providers.").setPositiveButton("OK",null).show());
        text(root,"Beta limitations: MobileFaceNet expression model; no background sensing, Whisper, Kokoro, or general language model on Android yet.",13,INK,false);
        tts=new TextToSpeech(this,code->{if(code==TextToSpeech.SUCCESS){ttsReady=true; }});
    }
    private int dp(int n){return Math.round(n*getResources().getDisplayMetrics().density);}
    private TextView text(LinearLayout parent,String value,int size,int color,boolean bold){TextView t=new TextView(this);t.setText(value);t.setTextSize(size);t.setTextColor(color);if(bold)t.setTypeface(null,Typeface.BOLD);t.setPadding(0,dp(5),0,dp(7));parent.addView(t);return t;}
    private LinearLayout card(String title){LinearLayout c=new LinearLayout(this);c.setOrientation(LinearLayout.VERTICAL);c.setPadding(dp(16),dp(12),dp(16),dp(16));GradientDrawable bg=new GradientDrawable();bg.setCornerRadius(dp(18));bg.setColor(Color.WHITE);c.setBackground(bg);LinearLayout.LayoutParams p=new LinearLayout.LayoutParams(-1,-2);p.topMargin=dp(12);root.addView(c,p);text(c,title,21,INK,true);return c;}
    private Button button(LinearLayout p,String label,View.OnClickListener click){Button b=new Button(this);b.setAllCaps(false);b.setText(label);b.setTextColor(TEAL);b.setOnClickListener(click);p.addView(b,new LinearLayout.LayoutParams(-1,-2));return b;}
    private CheckBox check(LinearLayout p,String label,boolean checked){CheckBox b=new CheckBox(this);b.setText(label);b.setChecked(checked);p.addView(b);return b;}
    private Spinner spinner(LinearLayout p,String[] values){Spinner s=new Spinner(this);ArrayAdapter<String> a=new ArrayAdapter<>(this,android.R.layout.simple_spinner_dropdown_item,values);s.setAdapter(a);p.addView(s);return s;}
    private String selectedMood(){String choice=manual.getSelectedItem().toString();return choice.equals("Auto")?live:choice;}
    private void capture(){snapshot=selectedMood();snapshotLabel.setText("Snapshot: "+snapshot+" · used for this request");}
    private void requestCamera(){if(checkSelfPermission(Manifest.permission.CAMERA)!=PackageManager.PERMISSION_GRANTED)requestPermissions(new String[]{Manifest.permission.CAMERA},11);else startCamera();}
    private void requestMic(){if(checkSelfPermission(Manifest.permission.RECORD_AUDIO)!=PackageManager.PERMISSION_GRANTED)requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO},12);else startVoice();}
    @Override public void onRequestPermissionsResult(int code,String[] p,int[] r){super.onRequestPermissionsResult(code,p,r);if(r.length>0&&r[0]==PackageManager.PERMISSION_GRANTED){if(!foreground)pendingPermission=code;else if(code==11)startCamera();else if(code==12)startVoice();}else if(code==11)faceDetails.setText("Camera permission denied");else assistant.setText("Microphone permission denied");}
    private void startCamera(){
        if(!foreground||cameraActive.getAndSet(true))return;
        int generation=++cameraGeneration;
        preview.setVisibility(View.VISIBLE);cameraButton.setText("Stop camera");faceDetails.setText("Loading local model…");
        cameraThread.execute(()->{
            try{if(engine==null)engine=new ExpressionEngine(this);engine.reset();}
            catch(Exception|LinkageError e){runOnUiThread(()->{if(generation==cameraGeneration){stopCamera();faceDetails.setText("Local expression model could not load.");}});return;}
            runOnUiThread(()->{
                if(generation!=cameraGeneration||!foreground)return;
                var future=ProcessCameraProvider.getInstance(this);
                future.addListener(()->{
                    if(generation!=cameraGeneration||!foreground)return;
                    try{
                        provider=future.get();Preview p=new Preview.Builder().build();p.setSurfaceProvider(preview.getSurfaceProvider());
                        ImageAnalysis a=new ImageAnalysis.Builder().setOutputImageFormat(ImageAnalysis.OUTPUT_IMAGE_FORMAT_RGBA_8888).setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST).build();
                        a.setAnalyzer(cameraThread,frame->{
                            try{
                                if(generation!=cameraGeneration||!cameraActive.get()||SystemClock.elapsedRealtime()-lastFrame<450)return;
                                lastFrame=SystemClock.elapsedRealtime();long begin=lastFrame;
                                ExpressionEngine.Result value=engine.analyze(frame);
                                runOnUiThread(()->{if(generation==cameraGeneration&&cameraActive.get()){live=value.mood();current.setText("Current expression: "+live);faceDetails.setText(value.detail()+" · "+(SystemClock.elapsedRealtime()-begin)+" ms");}});
                            }finally{frame.close();}
                        });
                        provider.unbindAll();provider.bindToLifecycle(this,CameraSelector.DEFAULT_FRONT_CAMERA,p,a);
                    }catch(Exception e){stopCamera();faceDetails.setText("Front camera unavailable. Select a mood manually.");}
                },ContextCompat.getMainExecutor(this));
            });
        });
    }
    private void stopCamera(){cameraActive.set(false);cameraGeneration++;if(provider!=null)provider.unbindAll();if(preview!=null)preview.setVisibility(View.GONE);live="Uncertain";current.setText("Current expression: Uncertain");faceDetails.setText("Camera off");cameraButton.setText("Enable front camera");}
    private void load(String type){load(type,false,false);}
    private void load(String type,boolean announce,boolean fromVoice){
        capture();activeType=type;String mood=snapshot,goal=mode.getSelectedItem().toString(),country=region.getSelectedItem().toString(),key=token.getText().toString().trim();
        int id=++requestGeneration;int voiceId=voiceGeneration;results.removeAllViews();shown=List.of();
        if(!online.isChecked()){render(Catalogue.offline(type,mood),"Offline suggestions · availability unverified");if(announce)announcePicks(fromVoice);return;}
        status.setText("Loading online "+type+" results…");for(int i=0;i<3;i++)text(results,"▰   Loading…",18,0xffaab8c0,false);
        networkThread.execute(()->{
            List<Catalogue.Pick> picks;String message;
            try{picks=Catalogue.search(type,mood,goal,country,key);if(picks.isEmpty())throw new Exception("No verified matches");message="Online results · "+mood+" · "+country;}
            catch(Exception e){picks=Catalogue.offline(type,mood);message="Online unavailable or no suitable results · offline fallback";}
            List<Catalogue.Pick> result=picks;String note=message;
            runOnUiThread(()->{if(id==requestGeneration&&foreground){render(result,note);if(announce&&voiceId==voiceGeneration)announcePicks(fromVoice);}});
        });
    }
    private void announcePicks(boolean fromVoice){
        List<String> names=new ArrayList<>();for(int i=0;i<Math.min(3,shown.size());i++)names.add((i+1)+". "+shown.get(i).title());
        String reply=status.getText()+". "+String.join("; ",names)+". Choose a number for details.";
        assistant.setText(reply);
        if(speak.isChecked())speakReply(reply,fromVoice);else if(fromVoice)afterReply();
    }
    private void render(List<Catalogue.Pick> picks,String note){shown=picks;status.setText(note);results.removeAllViews();for(int i=0;i<picks.size();i++){
        Catalogue.Pick item=picks.get(i);text(results,(i+1)+". "+item.title(),18,INK,true);text(results,item.detail(),13,INK,false);
        LinearLayout row=new LinearLayout(this);results.addView(row);Button save=button(row,"Save",v->save(item));save.setLayoutParams(new LinearLayout.LayoutParams(0,-2,1));
        if(!item.link().isBlank()){Button open=button(row,"Provider details",v->{try{startActivity(new Intent(Intent.ACTION_VIEW,Uri.parse(item.link())));}catch(Exception e){status.setText("No browser available");}});open.setLayoutParams(new LinearLayout.LayoutParams(0,-2,1));}
    }}
    private void save(Catalogue.Pick pick){if(!saved.contains(pick.title()))saved.add(pick.title());getPreferences(MODE_PRIVATE).edit().putStringSet("saved",new HashSet<>(saved)).apply();status.setText("Saved "+pick.title());}
    private void command(String raw,boolean voice){
        String q=MoodLogic.normalize(raw);if(q.isBlank()){if(voice)stopVoice("No speech recognized");return;}
        q=q.replaceAll("\\bone\\b","1").replaceAll("\\btwo\\b","2").replaceAll("\\bthree\\b","3");
        if(q.matches("[1-8]"))q="number "+q;
        String reply;
        if(q.matches(".*(stop listening|end conversation|go to standby).*")){stopVoice("Voice stopped");return;}
        else if(q.matches(".*(movie|film).*")){load("movie",true,voice);return;}
        else if(q.matches(".*(music|song|track).*")){load("music",true,voice);return;}
        else if(q.matches(".*(tv|television|show).*")&&!q.contains("mood")){load("tv",true,voice);return;}
        else if(q.contains("mood"))reply="The current selected mood is "+selectedMood()+". You can change it manually.";
        else if(q.matches("(save|number) [1-8]")){int n=Integer.parseInt(q.substring(q.length()-1))-1;if(n<shown.size()){Catalogue.Pick item=shown.get(n);if(q.startsWith("save")){save(item);reply="Saved "+item.title()+".";}else reply=item.title()+". "+item.detail();}else reply="That result is not available.";}
        else reply="General AI questions are not enabled in this Android beta. Try asking for movies, music, TV or your current mood.";
        assistant.setText("You: "+raw+"\nAssistant: "+reply);
        if(speak.isChecked())speakReply(reply,voice);else if(voice)afterReply();
    }
    private void startVoice(){if(!foreground)return;stopVoice("Preparing voice…");if(!SpeechRecognizer.isOnDeviceRecognitionAvailable(this)){assistant.setText("On-device speech recognition is not installed on this phone. Type commands instead.");return;}
        if(wake.isChecked()&&MoodLogic.normalize(phrase.getText().toString()).isEmpty()){assistant.setText("Enter a wake phrase first.");return;}
        voiceActive=true;waitingWake=wake.isChecked();followups=0;voiceButton.setText("Stop voice");listenOnce();
    }
    private void listenOnce(){if(!voiceActive||!foreground)return;int generation=++voiceGeneration;
        destroyRecognizer();recognizer=SpeechRecognizer.createOnDeviceSpeechRecognizer(this);
        recognizer.setRecognitionListener(new RecognitionListener(){
            public void onReadyForSpeech(Bundle p){assistant.setText(waitingWake?"Listening for “"+phrase.getText()+"”":"Listening for command…");}
            public void onBeginningOfSpeech(){}public void onRmsChanged(float rms){}public void onBufferReceived(byte[] b){}public void onEndOfSpeech(){}
            public void onError(int e){if(generation==voiceGeneration)stopVoice("Speech unavailable or no speech detected (code "+e+").");}
            public void onResults(Bundle b){if(generation!=voiceGeneration||!voiceActive)return;ui.removeCallbacks(voiceDeadline);ArrayList<String> list=b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);String heard=list==null||list.isEmpty()?"":list.get(0);
                voiceGeneration++;destroyRecognizer();if(waitingWake){if(!MoodLogic.wakeMatches(heard,phrase.getText().toString())){stopVoice("Wake phrase did not match: "+heard);return;}waitingWake=false;android.media.ToneGenerator tone=new android.media.ToneGenerator(android.media.AudioManager.STREAM_MUSIC,45);tone.startTone(android.media.ToneGenerator.TONE_PROP_BEEP,130);ui.postDelayed(tone::release,250);assistant.setText("Wake phrase matched · ready");ui.postDelayed(restartVoice,350);}else command(heard,true);}
            public void onPartialResults(Bundle b){}public void onEvent(int type,Bundle b){}
        });
        Intent request=new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL,RecognizerIntent.LANGUAGE_MODEL_FREE_FORM).putExtra(RecognizerIntent.EXTRA_LANGUAGE,"en-IN").putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE,true);
        try{recognizer.startListening(request);ui.removeCallbacks(voiceDeadline);ui.postDelayed(voiceDeadline,15000);}catch(RuntimeException e){stopVoice("On-device speech could not start.");}
    }
    private void startDictation(){if(!foreground)return;stopVoice("Preparing dictation");if(!SpeechRecognizer.isOnDeviceRecognitionAvailable(this)){assistant.setText("On-device speech unavailable");return;}
        voiceActive=true;voiceButton.setText("Stop voice");int gen=++voiceGeneration;recognizer=SpeechRecognizer.createOnDeviceSpeechRecognizer(this);
        recognizer.setRecognitionListener(new RecognitionListener(){
            public void onReadyForSpeech(Bundle b){assistant.setText("Dictating…");}public void onBeginningOfSpeech(){}public void onRmsChanged(float f){}public void onBufferReceived(byte[] b){}public void onEndOfSpeech(){}
            public void onError(int e){if(gen==voiceGeneration)stopVoice("Dictation unavailable");}
            public void onResults(Bundle b){if(gen!=voiceGeneration)return;ArrayList<String> list=b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);if(list!=null&&!list.isEmpty())question.setText(list.get(0));stopVoice("Dictation ready. Review and send.");}
            public void onPartialResults(Bundle b){}public void onEvent(int i,Bundle b){}
        });
        try{recognizer.startListening(new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL,RecognizerIntent.LANGUAGE_MODEL_FREE_FORM).putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE,true));ui.postDelayed(voiceDeadline,15000);}catch(RuntimeException e){stopVoice("Dictation unavailable");}
    }
    private void afterReply(){if(!voiceActive)return;if(followup.isChecked()&&followups++<5){assistant.append("\nFollow-up listening…");ui.postDelayed(restartVoice,350);}else{String previous=assistant.getText().toString();stopVoice(previous+"\nVoice session finished.");}}
    private void speakReply(String text,boolean fromVoice){
        if(!ttsReady||tts==null){if(fromVoice)afterReply();return;}Set<Voice> voices=tts.getVoices();
        Voice local=voices==null?null:voices.stream().filter(v->!v.isNetworkConnectionRequired()&&v.getLocale().getLanguage().equals("en")).findFirst().orElse(null);
        if(local==null){assistant.append("\nNo offline English voice installed.");if(fromVoice)afterReply();return;}
        destroyRecognizer();speaking=true;int gen=++voiceGeneration;voiceButton.setText("Stop voice");tts.setVoice(local);
        tts.setOnUtteranceProgressListener(new UtteranceProgressListener(){
            public void onStart(String id){} public void onDone(String id){done();}public void onError(String id){done();}
            private void done(){runOnUiThread(()->{if(gen!=voiceGeneration)return;speaking=false;voiceButton.setText(voiceActive?"Stop voice":"Start voice session");if(fromVoice)afterReply();});}
        });if(tts.speak(text,TextToSpeech.QUEUE_FLUSH,null,"mood-"+gen)==TextToSpeech.ERROR){speaking=false;if(fromVoice)afterReply();}
    }
    private void destroyRecognizer(){if(recognizer!=null){SpeechRecognizer old=recognizer;recognizer=null;old.destroy();}}
    private void stopVoice(String message){voiceGeneration++;voiceActive=false;speaking=false;ui.removeCallbacks(voiceDeadline);ui.removeCallbacks(restartVoice);destroyRecognizer();if(tts!=null)tts.stop();if(voiceButton!=null)voiceButton.setText("Start voice session");if(assistant!=null)assistant.setText(message);}
    @Override protected void onResume(){super.onResume();foreground=true;int code=pendingPermission;pendingPermission=0;if(code==11)startCamera();else if(code==12)startVoice();}
    @Override protected void onPause(){foreground=false;stopCamera();stopVoice("Voice off · app paused");requestGeneration++;super.onPause();}
    @Override protected void onDestroy(){cameraThread.shutdownNow();networkThread.shutdownNow();if(tts!=null)tts.shutdown();super.onDestroy();}
}
