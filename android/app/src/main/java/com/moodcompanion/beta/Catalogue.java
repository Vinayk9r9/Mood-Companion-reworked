package com.moodcompanion.beta;

import org.json.*;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.util.*;

final class Catalogue {
    record Pick(String title,String detail,String link,String artwork) {
        Pick(String title,String detail,String link){this(title,detail,link,"");}
    }
    private static String enc(String s){return android.net.Uri.encode(s);}
    private static JSONObject get(String endpoint,String token)throws Exception {
        HttpURLConnection c=(HttpURLConnection)new URL(endpoint).openConnection();
        c.setConnectTimeout(8000);c.setReadTimeout(8000);c.setInstanceFollowRedirects(false);
        if(!token.isEmpty()) c.setRequestProperty("Authorization","Bearer "+token);
        try {
            if(c.getResponseCode()!=200)throw new IOException("Provider returned "+c.getResponseCode());
            try(InputStream in=c.getInputStream()){
                ByteArrayOutputStream bytes=new ByteArrayOutputStream();byte[] buf=new byte[8192];int n;while((n=in.read(buf))!=-1){if(bytes.size()+n>2_000_000)throw new IOException("Response too large");bytes.write(buf,0,n);}
                return new JSONObject(new String(bytes.toByteArray(),StandardCharsets.UTF_8));
            }
        }finally{c.disconnect();}
    }
    static List<Pick> search(String type,String mood,String mode,String region,String tmdb,int rotation)throws Exception {
        if(!type.equals("music")&&!tmdb.isBlank())return screen(type,mood,mode,region,tmdb,rotation);
        boolean music=type.equals("music");
        String kind=music?"music":type.equals("tv")?"tvShow":"movie";
        String entity=music?"song":type.equals("tv")?"tvSeason":"movie";
        JSONObject data=get("https://itunes.apple.com/search?term="+enc(MoodLogic.term(mood,mode,music))+"&country="+enc(region)+"&media="+kind+"&entity="+entity+"&explicit=No&limit=30","");
        List<Pick> picks=new ArrayList<>();
        JSONArray rows=data.getJSONArray("results");
        for(int i=0;i<rows.length();i++){
            JSONObject row=rows.getJSONObject(i);
            if(music && !"notExplicit".equalsIgnoreCase(row.optString("trackExplicitness"))) continue;
            if(!music && !Set.of("G","PG","U","U/A 7+","TV-G","TV-Y","TV-Y7","TV-PG").contains(row.optString("contentAdvisoryRating")))continue;
            String title=row.optString("trackName",row.optString("collectionName"));
            String link=row.optString("trackViewUrl",row.optString("collectionViewUrl"));
            if(title.isBlank()||!link.startsWith("https://"))continue;
            picks.add(new Pick(title,row.optString("artistName")+" · "+row.optString("primaryGenreName")+" · Apple catalogue",link,row.optString("artworkUrl100")));
        }
        return rotate(picks,rotation,8);
    }
    private static List<Pick> screen(String type,String mood,String mode,String region,String token,int rotation)throws Exception {
        // Family genre is intentional for a general-audience test; adult titles are excluded.
        String path=type.equals("tv")?"tv":"movie";
        String term=MoodLogic.term(mood,mode,false);
        String extra=term.contains("comedy")?"%2C35":term.contains("drama")?"%2C18":term.contains("animation")?"%2C16":"";
        String endpoint="https://api.themoviedb.org/3/discover/"+path+"?include_adult=false&with_genres=10751"+extra+"&sort_by=popularity.desc&language=en-US&page="+(1+Math.floorMod(rotation,5));
        JSONArray rows=get(endpoint,token).getJSONArray("results");
        List<Pick> picks=new ArrayList<>();
        for(int i=0;i<rows.length()&&picks.size()<5&&i<5;i++){
            JSONObject row=rows.getJSONObject(i);
            if(row.optBoolean("adult",false))continue;
            int id=row.getInt("id");
            JSONObject info=get("https://api.themoviedb.org/3/"+path+"/"+id+"?append_to_response=watch/providers,"+(path.equals("tv")?"content_ratings":"release_dates"),token);
            // Only offer titles with an explicit family-appropriate regional classification.
            JSONObject certData=info.optJSONObject(path.equals("tv")?"content_ratings":"release_dates");
            JSONArray certs=certData==null?null:certData.optJSONArray("results");
            String cert="";
            if(certs!=null)for(int j=0;j<certs.length();j++){
                JSONObject c=certs.getJSONObject(j);if(!region.equals(c.optString("iso_3166_1")))continue;
                if(path.equals("tv"))cert=c.optString("rating");
                else{JSONArray dates=c.optJSONArray("release_dates");if(dates!=null)for(int k=0;k<dates.length();k++){String x=dates.getJSONObject(k).optString("certification");if(!x.isBlank()){if(cert.isBlank())cert=x;else if(!cert.equals(x))cert="Mixed";}}}
            }
            if(!Set.of("G","PG","U","U/A 7+","TV-G","TV-Y","TV-Y7","TV-PG").contains(cert))continue;
            JSONObject all=info.optJSONObject("watch/providers");
            JSONObject results=all==null?null:all.optJSONObject("results");
            JSONObject local=results==null?null:results.optJSONObject(region);
            String details="TMDB · "+cert+" · no verified regional listing";
            String link="https://www.themoviedb.org/"+path+"/"+id;
            if(local!=null){
                List<String> providers=new ArrayList<>();
                for(String category:new String[]{"flatrate","free","ads","rent","buy"}){
                    JSONArray list=local.optJSONArray(category);
                    if(list!=null)for(int j=0;j<list.length();j++)providers.add(list.getJSONObject(j).optString("provider_name")+" ("+category+")");
                }
                if(!providers.isEmpty())details="TMDB / JustWatch · "+cert+" · "+String.join(", ",providers);
                String url=local.optString("link");if(url.startsWith("https://www.themoviedb.org/"))link=url;
            }
            String poster=row.optString("poster_path","");
            String artwork=poster.startsWith("/")?"https://image.tmdb.org/t/p/w185"+poster:"";
            picks.add(new Pick(row.optString(path.equals("tv")?"name":"title"),details,link,artwork));
        }
        return picks;
    }
    static List<Pick> rotate(List<Pick> items,int rotation,int max){
        List<Pick> picks=new ArrayList<>(items);
        if(!picks.isEmpty())Collections.rotate(picks,-Math.floorMod(rotation*3,picks.size()));
        return picks.subList(0,Math.min(max,picks.size()));
    }
    static List<Pick> offline(String type,String mood,String mode,int rotation){
        String context=mode.equals("Change")?"Happy":mode.equals("Surprise")?"Uncertain":mood;
        if(type.equals("activity"))return AndroidExperience.activities(mood,mode,rotation).stream()
            .map(a->new Pick(a.title(),a.detail(),"")).collect(java.util.stream.Collectors.toList());
        String[] names;
        if(type.equals("music"))names=context.equals("Happy")
            ?new String[]{"Upbeat instrumental","Acoustic guitar","Jazz instrumentals","Orchestral adventure","Bright piano","Chill instrumental"}
            :new String[]{"Gentle piano","Ambient instrumental","Acoustic guitar","Classical instrumental","Soft jazz","Calm orchestral"};
        else if(type.equals("tv"))names=new String[]{"Bluey","Shaun the Sheep","The Magic School Bus","Wild Kratts","Hilda","Arthur"};
        else if(context.equals("Sad"))names=new String[]{"Inside Out","Finding Nemo","Winnie the Pooh","Paddington","Kiki's Delivery Service","My Neighbor Totoro"};
        else names=new String[]{"Finding Nemo","Paddington","Ratatouille","The Peanuts Movie","Inside Out","My Neighbor Totoro"};
        List<Pick> picks=new ArrayList<>();
        for(String title:names)picks.add(new Pick(title,"Offline suggestion · availability unverified",""));
        return rotate(picks,rotation,3);
    }
}
