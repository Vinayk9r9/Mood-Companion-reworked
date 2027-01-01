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
    private static final int INK=0xfff7f6fd, TEAL=0xffbeb6ff;
    private final ExecutorService cameraThread=Executors.newSingleThreadExecutor(), networkThread=Executors.newSingleThreadExecutor(), artworkThread=Executors.newFixedThreadPool(2);
    private final Handler ui=new Handler(Looper.getMainLooper());
    private final AtomicBoolean cameraActive=new AtomicBoolean();
    private volatile int cameraGeneration;
    private int requestGeneration, voiceGeneration, followups, pendingPermission;
    private volatile long lastFrame;
    private ExpressionEngine engine;
    private ProcessCameraProvider provider;
    private PreviewView preview;
    private TextView current,snapshotLabel,faceDetails,status,assistant;
    private LinearLayout root,results,shell,pageHost,transcript,activityResults,journalGraph,journalEntries,savedList;
    private ScrollView scroll,transcriptScroll;
    private final Map<String,LinearLayout> pages=new LinkedHashMap<>();
    private final Map<String,Button> navButtons=new LinkedHashMap<>();
    private TextView homeMood,homeContext,discoveryTitle,activityStatus;
    private Spinner journalSource;
    private CheckBox historyEnabled;
    private boolean light,adaptive;
    private String activePage="Home";
    private int rotation;
    private final List<AndroidExperience.CheckIn> entries=new ArrayList<>();
    private Button cameraButton,voiceButton;
    private Spinner manual,mode,region;
    private EditText phrase, question,token;
    private CheckBox online,speak,wake,followup;
    private TextToSpeech tts;
    private boolean ttsReady, voiceActive, waitingWake, foreground, speaking;
    private SpeechRecognizer recognizer;
    private String live="Uncertain", snapshot="Uncertain", snapshotSource="", activeType="movie";
    private long snapshotAt;
    private List<Catalogue.Pick> shown=List.of();
    private final ArrayList<String> saved=new ArrayList<>();
    private final Runnable voiceDeadline=()->stopVoice("Listening window ended");
    private final Runnable restartVoice=()->{if(voiceActive&&foreground&&!speaking)listenOnce();};

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        var prefs=getPreferences(MODE_PRIVATE);
        light=prefs.getBoolean("light",false);adaptive=prefs.getBoolean("adaptive",true);
        saved.addAll(prefs.getStringSet("saved",Set.of()));
        readJournal();
        shell=new LinearLayout(this);shell.setOrientation(LinearLayout.VERTICAL);
        shell.setOnApplyWindowInsetsListener((v,insets)->{
            var bars=insets.getInsets(WindowInsets.Type.systemBars());
            shell.setPadding(bars.left,bars.top,bars.right,bars.bottom);return insets;
        });
        LinearLayout heading=new LinearLayout(this);heading.setGravity(Gravity.CENTER_VERTICAL);
        heading.setPadding(dp(18),dp(10),dp(10),dp(6));shell.addView(heading);
        TextView brand=text(heading,"Mood Companion",22,INK,true);
        brand.setLayoutParams(new LinearLayout.LayoutParams(0,-2,1));
        button(heading,"Chat",v->showPage("Assistant",false)).setLayoutParams(new LinearLayout.LayoutParams(-2,dp(48)));
        HorizontalScrollView tabs=new HorizontalScrollView(this);tabs.setHorizontalScrollBarEnabled(false);tabs.setFillViewport(false);
        LinearLayout nav=new LinearLayout(this);nav.setPadding(dp(12),0,dp(12),dp(8));tabs.addView(nav);
        for(String name:AndroidExperience.PAGES){
            Button b=button(nav,name,v->showPage(name,true));navButtons.put(name,b);
            LinearLayout.LayoutParams lp=new LinearLayout.LayoutParams(-2,dp(48));lp.rightMargin=dp(6);b.setLayoutParams(lp);
        }
        shell.addView(tabs);
        scroll=new ScrollView(this);scroll.setFillViewport(true);
        pageHost=new LinearLayout(this);pageHost.setOrientation(LinearLayout.VERTICAL);pageHost.setPadding(dp(16),dp(4),dp(16),dp(20));
        scroll.addView(pageHost);shell.addView(scroll,new LinearLayout.LayoutParams(-1,0,1));setContentView(shell);
        for(String name:AndroidExperience.PAGES){
            LinearLayout page=new LinearLayout(this);page.setOrientation(LinearLayout.VERTICAL);page.setVisibility(View.GONE);
            pageHost.addView(page,new LinearLayout.LayoutParams(-1,-2));pages.put(name,page);
        }
        root=pages.get("Home");
        text(root,java.time.LocalDate.now().format(java.time.format.DateTimeFormatter.ofPattern("EEEE, MMMM d")),13,INK,false);
        text(root,"What would you like to do?",30,INK,true);
        LinearLayout hero=card("Current mood");
        homeMood=text(hero,"Uncertain",27,TEAL,true);
        homeContext=text(hero,"Choose your mood or use the live monitor.",14,INK,false);
        button(hero,"Open live monitor",v->showPage("Live monitor",false));
        button(hero,"Talk to the assistant",v->showPage("Assistant",false));
        LinearLayout next=card("Discover something");
        button(next,"Movies & TV",v->showPage("Movies & TV",true));
        button(next,"Music",v->showPage("Music",true));
        button(next,"Activities",v->showPage("Activities",true));
        button(next,"Mood journal",v->showPage("Journal",false));
        text(root,"Camera estimates are uncertain clues. You decide how you feel.",13,INK,false);

        root=pages.get("Live monitor");
        text(root,"Live monitor",29,INK,true);text(root,"On-device expression analysis",14,INK,false);
        LinearLayout moodCard=card("Camera");
        current=text(moodCard,"Current expression: Uncertain",20,INK,true);
        preview=new PreviewView(this);preview.setScaleType(PreviewView.ScaleType.FIT_CENTER);preview.setBackgroundColor(0xff101117);
        moodCard.addView(preview,new LinearLayout.LayoutParams(-1,dp(238)));preview.setVisibility(View.GONE);
        faceDetails=text(moodCard,"Camera off · no images saved or uploaded.",13,INK,false);
        cameraButton=button(moodCard,"Enable front camera",v->{if(cameraActive.get())stopCamera();else requestCamera();});
        LinearLayout moodControls=card("Recommendation mood");
        String[] selectable={"Auto","Happy","Sad","Angry","Fearful","Surprised","Disgusted","Neutral"};
        manual=spinner(moodControls,selectable);
        snapshotLabel=text(moodControls,"Snapshot: Uncertain",15,TEAL,true);
        button(moodControls,"Capture current mood",v->capture());
        text(moodControls,"Auto follows the camera. A held foreground snapshot can be used for up to 10 minutes after the camera stops. Manual selection overrides it.",13,INK,false);
        manual.setOnItemSelectedListener(new android.widget.AdapterView.OnItemSelectedListener(){
            public void onItemSelected(android.widget.AdapterView<?> p,View v,int position,long id){
                if(position>0){capture();}else if(snapshotSource.equals("Self report")){capture();}
                updateMoodSummary();
            }
            public void onNothingSelected(android.widget.AdapterView<?> p){}
        });

        // Discovery shares a held context and one result list across movie/TV and music tabs.
        LinearLayout musicPage=pages.remove("Music");pageHost.removeView(musicPage);
        root=pages.get("Movies & TV");pages.put("Music",root);
        discoveryTitle=text(root,"Movies & TV",29,INK,true);
        LinearLayout options=card("Discovery preferences");
        text(options,"Recommendation mode",14,INK,true);
        mode=spinner(options,new String[]{"Match","Change","Surprise"});
        mode.setSelection(Math.max(0,Arrays.asList("Match","Change","Surprise").indexOf(prefs.getString("mode","Match"))));
        text(options,"Region",14,INK,true);
        region=spinner(options,new String[]{"IN","US","GB","CA","AU"});
        region.setSelection(Math.max(0,Arrays.asList("IN","US","GB","CA","AU").indexOf(prefs.getString("region","IN"))));
        LinearLayout categories=new LinearLayout(this);options.addView(categories);
        for(String[] pair:new String[][]{{"Movies","movie"},{"TV","tv"},{"Music","music"}}){
            Button b=button(categories,pair[0],v->{showPage(pair[1].equals("music")?"Music":"Movies & TV",false);load(pair[1]);});
            b.setLayoutParams(new LinearLayout.LayoutParams(0,dp(52),1));
        }
        button(options,"Refresh · New picks",v->load(activePage.equals("Music")?"music":activeType.equals("tv")?"tv":"movie"));
        button(options,"Online recommendation settings",v->showPage("Settings",false));
        LinearLayout discover=card("Recommendations");
        status=text(discover,"Choose a category.",14,INK,false);
        results=new LinearLayout(this);results.setOrientation(LinearLayout.VERTICAL);discover.addView(results);

        root=pages.get("Activities");text(root,"Activities",29,INK,true);
        text(root,"Small ideas based on your chosen mood, not a diagnosis.",14,INK,false);
        LinearLayout activity=card("What to try");
        activityStatus=text(activity,"Choose your mood and get ideas.",14,INK,false);
        button(activity,"Change current mood",v->showPage("Live monitor",false));
        button(activity,"Refresh activities",v->load("activity"));
        activityResults=new LinearLayout(this);activityResults.setOrientation(LinearLayout.VERTICAL);activity.addView(activityResults);

        root=pages.get("Assistant");text(root,"Assistant",29,INK,true);
        LinearLayout voice=card("Conversation");
        ScrollView messages=new ScrollView(this);messages.setFillViewport(false);transcriptScroll=messages;
        transcript=new LinearLayout(this);transcript.setOrientation(LinearLayout.VERTICAL);
        messages.addView(transcript);voice.addView(messages,new LinearLayout.LayoutParams(-1,dp(250)));
        appendMessage(false,"Ask for music, movies, TV, activities, your current mood or a result number. General AI Q&A is not configured on Android.");
        assistant=text(voice,"Voice off",13,TEAL,false);
        question=new EditText(this);question.setHint("Type or dictate a message…");question.setMaxLines(4);voice.addView(question);
        button(voice,"Send",v->{String raw=question.getText().toString();if(!raw.isBlank()){stopVoice("Idle");question.setText("");command(raw,false);}});
        voiceButton=button(voice,"Start voice session",v->{if(voiceActive||speaking)stopVoice("Voice stopped");else requestMic();});
        button(voice,"Dictate message",v->{if(checkSelfPermission(Manifest.permission.RECORD_AUDIO)!=PackageManager.PERMISSION_GRANTED){requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO},13);return;}startDictation();});
        text(voice,"On-device speech only, if installed. Listening stops when the app leaves the foreground.",13,INK,false);
        button(voice,"View current recommendations",v->showPage(activeType.equals("activity")?"Activities":activeType.equals("music")?"Music":"Movies & TV",false));

        root=pages.get("Journal");text(root,"Mood journal",29,INK,true);
        LinearLayout log=card("Check in");
        EditText note=new EditText(this);note.setHint("Optional private note");note.setMaxLines(3);log.addView(note);
        button(log,"Save mood check-in",v->{
            String mood=selectedMood();
            if(!AndroidExperience.validMood(mood)){Toast.makeText(this,"Choose a mood before saving.",Toast.LENGTH_SHORT).show();return;}
            recordMood(mood,manual.getSelectedItem().toString().equals("Auto")?"Camera estimate":"Self report",note.getText().toString(),true);
            note.setText("");renderJournal();
        });
        LinearLayout historyCard=card("Last seven days");
        journalSource=spinner(historyCard,new String[]{"All sources","Self report","Camera estimate"});
        journalGraph=new LinearLayout(this);journalGraph.setOrientation(LinearLayout.VERTICAL);historyCard.addView(journalGraph);
        journalEntries=new LinearLayout(this);journalEntries.setOrientation(LinearLayout.VERTICAL);historyCard.addView(journalEntries);
        journalSource.setOnItemSelectedListener(new android.widget.AdapterView.OnItemSelectedListener(){
            public void onItemSelected(android.widget.AdapterView<?> p,View v,int pos,long id){renderJournal();}
            public void onNothingSelected(android.widget.AdapterView<?> p){}
        });
        String oldJournal=prefs.getString("journal","");if(!oldJournal.isBlank())button(historyCard,"View previous beta journal",v->new android.app.AlertDialog.Builder(this).setTitle("Previous journal").setMessage(oldJournal).setPositiveButton("Close",null).show());

        root=pages.get("Saved");text(root,"Saved",29,INK,true);
        LinearLayout savedCard=card("Your saved titles");
        savedList=new LinearLayout(this);savedList.setOrientation(LinearLayout.VERTICAL);savedCard.addView(savedList);

        root=pages.get("Settings");text(root,"Settings",29,INK,true);
        LinearLayout appearance=card("Appearance");
        CheckBox lightToggle=check(appearance,"Light theme",light);
        lightToggle.setOnCheckedChangeListener((b,value)->{light=value;prefs.edit().putBoolean("light",value).apply();applyAppearance();});
        CheckBox adaptiveToggle=check(appearance,"Mood-adaptive gradients",adaptive);
        adaptiveToggle.setOnCheckedChangeListener((b,value)->{adaptive=value;prefs.edit().putBoolean("adaptive",value).apply();applyAppearance();});
        LinearLayout recommendations=card("Recommendations");
        online=check(recommendations,"Fetch online catalogue results",prefs.getBoolean("online",false));
        online.setOnCheckedChangeListener((b,value)->prefs.edit().putBoolean("online",value).apply());
        text(recommendations,"Online discovery sends the selected genre and region. Camera and journal data stay on this phone.",13,INK,false);
        token=new EditText(this);token.setSingleLine(true);token.setHint("Optional TMDB read token");token.setInputType(129);recommendations.addView(token);
        text(recommendations,"No token: Apple catalogue. A TMDB read token is used only during this session and is never packaged or saved.",13,INK,false);
        LinearLayout voiceSettings=card("Voice & AI");
        speak=check(voiceSettings,"Read answers using an offline Android voice",prefs.getBoolean("speak",false));
        wake=check(voiceSettings,"Require a wake phrase in voice sessions",prefs.getBoolean("wake",false));
        phrase=new EditText(this);phrase.setSingleLine(true);phrase.setText(prefs.getString("phrase","Hey Miku"));phrase.setHint("Custom wake phrase");voiceSettings.addView(phrase);
        followup=check(voiceSettings,"Allow up to five hands-free follow-up replies",prefs.getBoolean("followup",false));
        text(voiceSettings,"Voice sessions require an explicit Start action. Offline Android recognition and TTS replace Faster Whisper and Kokoro. No background microphone.",13,INK,false);
        for(CheckBox choice:new CheckBox[]{speak,wake,followup})choice.setOnCheckedChangeListener((b,value)->{stopVoice("Settings changed · voice off");savePreferences();});
        LinearLayout features=card("Features & data");
        historyEnabled=check(features,"Record confident recommendation snapshots",prefs.getBoolean("historyEnabled",false));
        historyEnabled.setOnCheckedChangeListener((b,value)->prefs.edit().putBoolean("historyEnabled",value).apply());
        text(features,"Camera estimates are labelled separately from self-reports. Journal history stays on this phone.",13,INK,false);
        button(features,"Erase saved data",v->new android.app.AlertDialog.Builder(this).setMessage("Delete saved titles and journal entries?").setNegativeButton("Cancel",null).setPositiveButton("Erase",(d,w)->{
            prefs.edit().remove("saved").remove("journal").remove("journalV2").apply();saved.clear();entries.clear();renderSaved();renderJournal();
        }).show());
        LinearLayout about=card("Models & privacy");
        text(about,"MobileFaceNet expression model · on-device. No background sensing, desktop neural speech, or general language model in this build.",13,INK,false);
        button(about,"Model and provider notices",v->new android.app.AlertDialog.Builder(this).setTitle("Notices").setMessage("OpenCV Zoo YuNet (MIT) and MobileFaceNet (Apache 2.0); full licences and NOTICE.md are bundled in APK assets. Online data: Apple iTunes Search or TMDB, watch listings via JustWatch. This app is not endorsed by these providers.").setPositiveButton("OK",null).show());
        tts=new TextToSpeech(this,code->{if(code==TextToSpeech.SUCCESS)ttsReady=true;});
        renderSaved();renderJournal();showPage("Home",false);
    }

    private void showPage(String name,boolean discover){
        if(!pages.containsKey(name))return;
        if(!name.equals("Live monitor")&&cameraActive.get()){if(AndroidExperience.validMood(selectedMood()))capture();stopCamera();}
        activePage=name;
        for(LinearLayout page:new HashSet<>(pages.values()))page.setVisibility(View.GONE);
        pages.get(name).setVisibility(View.VISIBLE);
        if(name.equals("Movies & TV")||name.equals("Music")){
            discoveryTitle.setText(name);
            if(discover)load(name.equals("Music")?"music":activeType.equals("tv")?"tv":"movie");
        }
        if(name.equals("Activities")&&discover)load("activity");
        if(name.equals("Journal"))renderJournal();
        if(name.equals("Saved"))renderSaved();
        scroll.scrollTo(0,0);applyAppearance();
    }
    private void updateMoodSummary(){
        if(homeMood==null||manual==null||manual.getSelectedItem()==null)return;
        homeMood.setText(selectedMood());homeContext.setText("Current: "+selectedMood()+" · recommendation snapshot: "+snapshot);
    }
    private void savePreferences(){
        if(phrase==null||mode==null||region==null||followup==null)return;
        getPreferences(MODE_PRIVATE).edit().putBoolean("speak",speak.isChecked()).putBoolean("wake",wake.isChecked())
            .putBoolean("followup",followup.isChecked()).putString("phrase",phrase.getText().toString().trim())
            .putString("mode",mode.getSelectedItem().toString()).putString("region",region.getSelectedItem().toString()).apply();
    }
    private void appendMessage(boolean user,String value){
        if(transcript==null)return;
        TextView turn=text(transcript,(user?"You":"Companion")+"\n"+value,15,INK,false);turn.setTag(user?"userBubble":"assistantBubble");
        LinearLayout.LayoutParams lp=new LinearLayout.LayoutParams(-1,-2);lp.bottomMargin=dp(8);turn.setLayoutParams(lp);
        turn.setPadding(dp(12),dp(10),dp(12),dp(10));while(transcript.getChildCount()>30)transcript.removeViewAt(0);
        if(transcriptScroll!=null)transcriptScroll.post(()->transcriptScroll.fullScroll(View.FOCUS_DOWN));applyAppearance();
    }
    private void readJournal(){
        try{org.json.JSONArray array=new org.json.JSONArray(getPreferences(MODE_PRIVATE).getString("journalV2","[]"));
            for(int i=0;i<array.length();i++){var item=array.getJSONObject(i);String mood=item.getString("mood");
                if(AndroidExperience.validMood(mood))entries.add(new AndroidExperience.CheckIn(item.getLong("time"),mood,item.getString("source"),item.optString("note")));}
        }catch(org.json.JSONException ignored){}
    }
    private void recordMood(String mood,String source,String note,boolean explicit){
        var entry=new AndroidExperience.CheckIn(System.currentTimeMillis(),mood,source,note);
        if(!AndroidExperience.validMood(mood)||(!explicit&&!AndroidExperience.shouldLog(entries,entry)))return;
        entries.add(entry);while(entries.size()>500)entries.remove(0);
        org.json.JSONArray array=new org.json.JSONArray();
        try{for(var e:entries)array.put(new org.json.JSONObject().put("time",e.time()).put("mood",e.mood()).put("source",e.source()).put("note",e.note()));
            getPreferences(MODE_PRIVATE).edit().putString("journalV2",array.toString()).apply();
        }catch(org.json.JSONException ignored){}
    }
    private void renderJournal(){
        if(journalGraph==null||journalEntries==null||journalSource==null||journalSource.getSelectedItem()==null)return;
        journalGraph.removeAllViews();journalEntries.removeAllViews();
        String source=journalSource.getSelectedItem().toString();
        java.time.LocalDate today=java.time.LocalDate.now();
        int[][] counts=AndroidExperience.weekCounts(entries,today,java.time.ZoneId.systemDefault(),source);
        for(int i=0;i<7;i++){
            LinearLayout row=new LinearLayout(this);row.setGravity(Gravity.CENTER_VERTICAL);journalGraph.addView(row);
            TextView day=text(row,today.minusDays(6-i).format(java.time.format.DateTimeFormatter.ofPattern("EEE d")),12,INK,false);
            day.setLayoutParams(new LinearLayout.LayoutParams(dp(62),-2));
            LinearLayout bars=new LinearLayout(this);row.addView(bars,new LinearLayout.LayoutParams(0,dp(17),1));
            int total=Arrays.stream(counts[i]).sum();
            if(total==0){text(bars,"—",12,INK,false);bars.setContentDescription("No check-ins");}
            else {StringBuilder labels=new StringBuilder();for(int j=0;j<counts[i].length;j++)if(counts[i][j]>0){
                View segment=new View(this);segment.setBackgroundColor(AndroidExperience.COLORS.get(AndroidExperience.MOODS[j]));
                bars.addView(segment,new LinearLayout.LayoutParams(0,-1,counts[i][j]));labels.append(AndroidExperience.MOODS[j]).append(" ").append(counts[i][j]).append(", ");
            }bars.setContentDescription(labels.toString());}
            TextView count=text(row,String.valueOf(total),13,INK,false);count.setLayoutParams(new LinearLayout.LayoutParams(dp(26),-2));count.setGravity(Gravity.CENTER);
        }
        text(journalGraph,"Colours represent mood categories; bar widths show proportions, not severity.",12,INK,false);
        int n=0;for(int i=entries.size()-1;i>=0&&n<25;i--){var e=entries.get(i);if(!source.equals("All sources")&&!source.equals(e.source()))continue;n++;
            text(journalEntries,e.mood()+" · "+e.source(),16,TEAL,true);
            text(journalEntries,java.text.DateFormat.getDateTimeInstance().format(new Date(e.time()))+(e.note().isBlank()?"":"\n"+e.note()),13,INK,false);
        }if(n==0)text(journalEntries,"No check-ins for this source yet.",14,INK,false);
        applyAppearance();
    }
    private void renderSaved(){
        if(savedList==null)return;savedList.removeAllViews();
        for(String title:saved){LinearLayout row=new LinearLayout(this);row.setGravity(Gravity.CENTER_VERTICAL);savedList.addView(row);
            TextView label=text(row,title,16,INK,true);label.setLayoutParams(new LinearLayout.LayoutParams(0,-2,1));
            Button remove=button(row,"Remove",v->{saved.remove(title);getPreferences(MODE_PRIVATE).edit().putStringSet("saved",new HashSet<>(saved)).apply();renderSaved();});
            remove.setLayoutParams(new LinearLayout.LayoutParams(-2,-2));
        }if(saved.isEmpty())text(savedList,"Nothing saved yet. Save a recommendation to find it here.",14,INK,false);applyAppearance();
    }
    private int dp(int n){return Math.round(n*getResources().getDisplayMetrics().density);}
    private int accent(){return AndroidExperience.accent(snapshot,adaptive);}
    private int ink(){return light?0xff181820:0xfff7f6fd;}
    private int surface(){return light?0xfffdfcff:0xff1b1d26;}
    private int base(){return light?0xfff4f4fa:0xff101117;}
    private int muted(){return light?0xff55566b:0xffb2b4c4;}
    private int blend(int a,int b,float ratio){return Color.rgb((int)(Color.red(a)*(1-ratio)+Color.red(b)*ratio),(int)(Color.green(a)*(1-ratio)+Color.green(b)*ratio),(int)(Color.blue(a)*(1-ratio)+Color.blue(b)*ratio));}
    private GradientDrawable round(int color,int border,int radius){GradientDrawable d=new GradientDrawable();d.setColor(color);d.setCornerRadius(dp(radius));if(border!=0)d.setStroke(dp(1),border);return d;}
    private void applyAppearance(){
        if(shell==null)return;
        GradientDrawable atmosphere=new GradientDrawable(GradientDrawable.Orientation.TL_BR,new int[]{blend(base(),accent(),light?.34f:.17f),base(),base()});
        shell.setBackground(atmosphere);getWindow().setStatusBarColor(base());getWindow().setNavigationBarColor(base());
        getWindow().getDecorView().setSystemUiVisibility(light?View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR|View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR:0);
        styleTree(shell);
        for(var entry:navButtons.entrySet()){Button b=entry.getValue();boolean selected=entry.getKey().equals(activePage);b.setTextColor(selected?0xff141521:ink());b.setBackground(round(selected?accent():surface(),blend(surface(),ink(),.15f),14));}
    }
    private void styleTree(View view){
        Object tag=view.getTag();
        if("card".equals(tag))view.setBackground(round(surface(),blend(surface(),ink(),.12f),20));
        if(view instanceof CheckBox b){b.setTextColor(ink());b.setButtonTintList(android.content.res.ColorStateList.valueOf(light?0xff554b91:accent()));}
        else if(view instanceof Button b){b.setTextColor(ink());b.setBackground(round(blend(surface(),accent(),light?.17f:.10f),blend(surface(),ink(),.13f),14));}
        else if(view instanceof EditText e){e.setTextColor(ink());e.setHintTextColor(muted());e.setBackground(round(base(),blend(surface(),ink(),.18f),12));e.setPadding(dp(12),dp(10),dp(12),dp(10));}
        else if(view instanceof TextView t){t.setTextColor("accent".equals(tag)?(light?0xff51468d:accent()):"muted".equals(tag)?muted():ink());
            if("userBubble".equals(tag)||"assistantBubble".equals(tag))t.setBackground(round("userBubble".equals(tag)?blend(surface(),accent(),.18f):base(),0,12));}
        else if(view instanceof Spinner s){s.setBackgroundTintList(android.content.res.ColorStateList.valueOf(muted()));}
        if(view instanceof ViewGroup group)for(int i=0;i<group.getChildCount();i++)styleTree(group.getChildAt(i));
    }
    private TextView text(LinearLayout parent,String value,int size,int color,boolean bold){
        TextView t=new TextView(this);t.setText(value);t.setTextSize(size);t.setTag(color==TEAL?"accent":size<=14?"muted":"text");
        t.setTextColor(color==TEAL?(light?0xff51468d:accent()):size<=14?muted():ink());if(bold)t.setTypeface(null,Typeface.BOLD);
        t.setPadding(0,dp(5),0,dp(7));parent.addView(t);return t;
    }
    private LinearLayout card(String title){LinearLayout c=new LinearLayout(this);c.setOrientation(LinearLayout.VERTICAL);c.setPadding(dp(16),dp(12),dp(16),dp(16));c.setTag("card");
        c.setBackground(round(surface(),blend(surface(),ink(),.12f),20));LinearLayout.LayoutParams p=new LinearLayout.LayoutParams(-1,-2);p.topMargin=dp(12);root.addView(c,p);text(c,title,21,INK,true);return c;}
    private Button button(LinearLayout p,String label,View.OnClickListener click){Button b=new Button(this);b.setAllCaps(false);b.setText(label);b.setTextColor(ink());b.setMinHeight(dp(48));b.setBackgroundTintList(null);
        b.setBackground(round(blend(surface(),accent(),.10f),blend(surface(),ink(),.15f),14));b.setOnClickListener(click);
        LinearLayout.LayoutParams params=new LinearLayout.LayoutParams(-1,-2);params.topMargin=dp(5);params.bottomMargin=dp(3);p.addView(b,params);return b;}
    private CheckBox check(LinearLayout p,String label,boolean checked){CheckBox b=new CheckBox(this);b.setText(label);b.setTextColor(ink());b.setMinHeight(dp(48));b.setChecked(checked);p.addView(b);return b;}
    private Spinner spinner(LinearLayout p,String[] values){Spinner s=new Spinner(this);
        ArrayAdapter<String> a=new ArrayAdapter<String>(this,android.R.layout.simple_spinner_item,values){
            @Override public View getView(int position,View convert,ViewGroup parent){View v=super.getView(position,convert,parent);if(v instanceof TextView t){t.setTextColor(ink());t.setPadding(dp(8),dp(10),dp(8),dp(10));}return v;}
            @Override public View getDropDownView(int position,View convert,ViewGroup parent){View v=super.getDropDownView(position,convert,parent);v.setBackgroundColor(surface());if(v instanceof TextView t)t.setTextColor(ink());return v;}
        };a.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item);s.setAdapter(a);s.setMinimumHeight(dp(48));p.addView(s);return s;
    }
    private String selectedMood(){String choice=manual.getSelectedItem().toString();return choice.equals("Auto")?live:choice;}
    private void capture(){
        snapshot=selectedMood();snapshotAt=SystemClock.elapsedRealtime();
        snapshotSource=manual.getSelectedItem().toString().equals("Auto")?"Camera estimate":"Self report";
        showSnapshot();
    }
    private void showSnapshot(){snapshotLabel.setText("Snapshot: "+snapshot+" · used for recommendations");updateMoodSummary();applyAppearance();}
    private void captureForRequest(){
        if(!manual.getSelectedItem().toString().equals("Auto")||AndroidExperience.validMood(live))capture();
        else if(!AndroidExperience.validMood(snapshot)||SystemClock.elapsedRealtime()-snapshotAt>600_000)capture();
        else showSnapshot();
    }
    private void requestCamera(){if(checkSelfPermission(Manifest.permission.CAMERA)!=PackageManager.PERMISSION_GRANTED)requestPermissions(new String[]{Manifest.permission.CAMERA},11);else startCamera();}
    private void requestMic(){if(checkSelfPermission(Manifest.permission.RECORD_AUDIO)!=PackageManager.PERMISSION_GRANTED)requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO},12);else startVoice();}
    @Override public void onRequestPermissionsResult(int code,String[] p,int[] r){super.onRequestPermissionsResult(code,p,r);if(r.length>0&&r[0]==PackageManager.PERMISSION_GRANTED){if(!foreground)pendingPermission=code;else if(code==11&&activePage.equals("Live monitor"))startCamera();else if(code==12&&activePage.equals("Assistant"))startVoice();else if(code==13&&activePage.equals("Assistant"))startDictation();}else if(code==11)faceDetails.setText("Camera permission denied");else assistant.setText("Microphone permission denied");}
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
                                runOnUiThread(()->{if(generation==cameraGeneration&&cameraActive.get()){live=value.mood();current.setText("Current expression: "+live);updateMoodSummary();faceDetails.setText(value.detail()+" · "+(SystemClock.elapsedRealtime()-begin)+" ms");}});
                            }finally{frame.close();}
                        });
                        provider.unbindAll();provider.bindToLifecycle(this,CameraSelector.DEFAULT_FRONT_CAMERA,p,a);
                    }catch(Exception e){stopCamera();faceDetails.setText("Front camera unavailable. Select a mood manually.");}
                },ContextCompat.getMainExecutor(this));
            });
        });
    }
    private void stopCamera(){cameraActive.set(false);cameraGeneration++;if(provider!=null)provider.unbindAll();if(preview!=null)preview.setVisibility(View.GONE);live="Uncertain";current.setText("Current expression: Uncertain");faceDetails.setText("Camera off");cameraButton.setText("Enable front camera");updateMoodSummary();}
    private void load(String type){load(type,false,false);}
    private TextView resultStatus(){return activeType.equals("activity")?activityStatus:status;}
    private LinearLayout resultContainer(){return activeType.equals("activity")?activityResults:results;}
    private void load(String type,boolean announce,boolean fromVoice){
        captureForRequest();activeType=type;String mood=snapshot,goal=mode.getSelectedItem().toString(),country=region.getSelectedItem().toString(),key=token.getText().toString().trim();
        savePreferences();
        if(historyEnabled.isChecked()&&AndroidExperience.validMood(mood))recordMood(mood,snapshotSource,"",false);
        int id=++requestGeneration;int voiceId=voiceGeneration;int seed=rotation++;
        resultContainer().removeAllViews();shown=List.of();
        if(type.equals("activity")||!online.isChecked()){
            render(Catalogue.offline(type,mood,goal,seed),type.equals("activity")?"Activity ideas · "+mood:"Offline suggestions · availability unverified. Enable online discovery in Settings.");
            if(announce)announcePicks(fromVoice);return;
        }
        resultStatus().setText("Loading online "+type+" results…");
        for(int i=0;i<3;i++)text(resultContainer(),"▰   Loading…",18,INK,false);
        networkThread.execute(()->{
            List<Catalogue.Pick> picks;String message;
            try{picks=Catalogue.search(type,mood,goal,country,key,seed);if(picks.isEmpty())throw new Exception("No verified matches");message="Online results · "+mood+" · "+country;}
            catch(Exception e){picks=Catalogue.offline(type,mood,goal,seed);message="Online unavailable or no suitable results · offline fallback";}
            List<Catalogue.Pick> result=picks;String note=message;
            runOnUiThread(()->{if(id==requestGeneration&&foreground){render(result,note);if(announce&&voiceId==voiceGeneration)announcePicks(fromVoice);}});
        });
    }
    private void announcePicks(boolean fromVoice){
        List<String> names=new ArrayList<>();for(int i=0;i<Math.min(3,shown.size());i++)names.add((i+1)+". "+shown.get(i).title());
        String reply=resultStatus().getText()+". "+String.join("; ",names)+". Choose a number for details.";
        appendMessage(false,reply);assistant.setText("Recommendations ready");
        if(speak.isChecked())speakReply(reply,fromVoice);else if(fromVoice)afterReply();
    }
    private void render(List<Catalogue.Pick> picks,String note){
        shown=picks;resultStatus().setText(note);LinearLayout container=resultContainer();container.removeAllViews();
        for(int i=0;i<picks.size();i++){
            Catalogue.Pick item=picks.get(i);LinearLayout card=new LinearLayout(this);card.setOrientation(LinearLayout.VERTICAL);
            card.setPadding(dp(10),dp(10),dp(10),dp(10));card.setTag("card");
            LinearLayout.LayoutParams cardParams=new LinearLayout.LayoutParams(-1,-2);cardParams.topMargin=dp(10);container.addView(card,cardParams);
            LinearLayout info=new LinearLayout(this);info.setGravity(Gravity.CENTER_VERTICAL);card.addView(info);
            if(online.isChecked()&&!item.artwork().isBlank()){
                ImageView image=new ImageView(this);image.setScaleType(ImageView.ScaleType.FIT_CENTER);
                image.setContentDescription(item.title()+" artwork");info.addView(image,new LinearLayout.LayoutParams(dp(76),dp(100)));
                loadArtwork(item.artwork(),image,requestGeneration);
            }
            LinearLayout copy=new LinearLayout(this);copy.setOrientation(LinearLayout.VERTICAL);copy.setPadding(dp(8),0,0,0);info.addView(copy,new LinearLayout.LayoutParams(0,-2,1));
            text(copy,(i+1)+". "+item.title(),18,INK,true);text(copy,item.detail(),13,INK,false);
            LinearLayout row=new LinearLayout(this);card.addView(row);
            Button save=button(row,"Save",v->save(item));save.setLayoutParams(new LinearLayout.LayoutParams(0,-2,1));
            if(!item.link().isBlank()){
                Button open=button(row,"Provider details",v->{try{
                    Uri uri=Uri.parse(item.link());if(!"https".equals(uri.getScheme()))return;
                    startActivity(new Intent(Intent.ACTION_VIEW,uri));
                }catch(Exception e){resultStatus().setText("No browser available");}});open.setLayoutParams(new LinearLayout.LayoutParams(0,-2,1));
            }
        }applyAppearance();
    }
    private void loadArtwork(String address,ImageView target,int generation){
        artworkThread.execute(()->{
            java.net.HttpURLConnection connection=null;
            try{
                java.net.URL url=new java.net.URL(address);String host=url.getHost();
                if(!url.getProtocol().equals("https")||!(host.equals("image.tmdb.org")||host.endsWith(".mzstatic.com")))return;
                connection=(java.net.HttpURLConnection)url.openConnection();connection.setInstanceFollowRedirects(false);connection.setConnectTimeout(4000);connection.setReadTimeout(4000);
                if(connection.getResponseCode()!=200)return;
                try(java.io.InputStream stream=connection.getInputStream()){
                    java.io.ByteArrayOutputStream buffer=new java.io.ByteArrayOutputStream();byte[] chunk=new byte[4096];int count;
                    while((count=stream.read(chunk))!=-1){if(buffer.size()+count>500000)return;buffer.write(chunk,0,count);}
                    byte[] bytes=buffer.toByteArray();
                    android.graphics.BitmapFactory.Options bounds=new android.graphics.BitmapFactory.Options();bounds.inJustDecodeBounds=true;
                    android.graphics.BitmapFactory.decodeByteArray(bytes,0,bytes.length,bounds);
                    if(bounds.outWidth<=0||bounds.outHeight<=0||bounds.outWidth>1024||bounds.outHeight>1024)return;
                    android.graphics.Bitmap bitmap=android.graphics.BitmapFactory.decodeByteArray(bytes,0,bytes.length);
                    if(bitmap!=null)runOnUiThread(()->{if(generation==requestGeneration&&foreground)target.setImageBitmap(bitmap);});
                }
            }catch(Exception ignored){}finally{if(connection!=null)connection.disconnect();}
        });
    }
    private void save(Catalogue.Pick pick){
        if(!saved.contains(pick.title()))saved.add(pick.title());
        getPreferences(MODE_PRIVATE).edit().putStringSet("saved",new HashSet<>(saved)).apply();resultStatus().setText("Saved "+pick.title());renderSaved();
    }
    private void command(String raw,boolean voice){
        String q=MoodLogic.normalize(raw);if(q.isBlank()){if(voice)stopVoice("No speech recognized");return;}
        appendMessage(true,raw);
        String declared=AndroidExperience.reportedMood(raw);
        if(!declared.isBlank()){
            for(int i=0;i<manual.getCount();i++)if(declared.equals(manual.getItemAtPosition(i))){manual.setSelection(i);break;}
            capture();if(historyEnabled.isChecked())recordMood(declared,"Self report","",true);
        }
        q=q.replaceAll("\\bone\\b","1").replaceAll("\\btwo\\b","2").replaceAll("\\bthree\\b","3");
        if(q.matches("[1-8]"))q="number "+q;
        String reply;
        if(q.matches(".*(stop listening|end conversation|go to standby).*")){stopVoice("Voice stopped");return;}
        else if(q.matches("(save|number) [1-8]")||q.matches("(play|watch|choose) [1-8]")){
            int n=Integer.parseInt(q.substring(q.length()-1))-1;
            if(n<shown.size()){
                Catalogue.Pick item=shown.get(n);
                if(q.startsWith("save")){save(item);reply="Saved "+item.title()+".";}
                else reply=item.title()+". "+item.detail()+(item.link().isBlank()?"":" Open its provider details in discovery.");
            }else reply="That result is not available.";
        }
        else if(q.matches(".*(more picks|more pics|new picks|refresh recommendations|other suggestions).*")&&!q.contains("image")){load(activeType,true,voice);return;}
        else if(q.matches("(open|show|take me to)( my| the)? (journal|saved|settings|live monitor|home)")){
            String page=q.endsWith("journal")?"Journal":q.endsWith("saved")?"Saved":q.endsWith("settings")?"Settings":q.endsWith("live monitor")?"Live monitor":"Home";
            showPage(page,false);reply="Opened "+page+".";
        }
        else if(q.matches(".*(movie|film).*")){load("movie",true,voice);return;}
        else if(q.matches(".*(music|song|track).*")){load("music",true,voice);return;}
        else if(q.matches(".*(tv|television|show).*")&&!q.contains("mood")){load("tv",true,voice);return;}
        else if(q.matches(".*(activit|something to do|what should i do).*")){load("activity",true,voice);return;}
        else if(!declared.isBlank())reply="Selected mood: "+declared+". Recommendations will use your selection.";
        else if(q.contains("mood"))reply="The current selected mood is "+selectedMood()+". Your recommendation snapshot is "+snapshot+".";
        else if(q.matches("(hi|hello|hey)"))reply="Hello! Ask me for recommendations or open your journal.";
        else if(q.matches("(thanks|thank you)"))reply="You're welcome.";
        else reply="General AI questions are not configured in this Android build. Try asking for movies, music, TV, activities or your current mood.";
        appendMessage(false,reply);assistant.setText("Reply ready");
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
    @Override protected void onResume(){super.onResume();foreground=true;int code=pendingPermission;pendingPermission=0;if(code==11&&activePage.equals("Live monitor"))startCamera();else if(code==12&&activePage.equals("Assistant"))startVoice();else if(code==13&&activePage.equals("Assistant"))startDictation();if((code==0)&&(activePage.equals("Music")||activePage.equals("Movies & TV"))&&status!=null&&status.getText().toString().startsWith("Loading"))load(activeType);}
    @Override protected void onPause(){foreground=false;savePreferences();if(cameraActive.get()&&AndroidExperience.validMood(selectedMood()))capture();stopCamera();stopVoice("Voice off · app paused");requestGeneration++;super.onPause();}
    @Override protected void onDestroy(){cameraThread.shutdownNow();networkThread.shutdownNow();artworkThread.shutdownNow();if(tts!=null)tts.shutdown();super.onDestroy();}
}
