package com.moodcompanion.beta;

import org.json.*;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.util.*;

final class Catalogue {
    record Pick(String title,String detail,String link) {}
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
    static List<Pick> search(String type,String mood,String mode,String region,String tmdb)throws Exception {
        if(!type.equals("music")&&!tmdb.isBlank())return screen(type,mood,mode,region,tmdb);
        boolean music=type.equals("music");
        String kind=music?"music":type.equals("tv")?"tvShow":"movie";
        String entity=music?"song":type.equals("tv")?"tvSeason":"movie";
        JSONObject data=get("https://itunes.apple.com/search?term="+enc(MoodLogic.term(mood,mode,music))+"&country="+enc(region)+"&media="+kind+"&entity="+entity+"&explicit=No&limit=30","");
        List<Pick> picks=new ArrayList<>();
        JSONArray rows=data.getJSONArray("results");
        for(int i=0;i<rows.length()&&picks.size()<8;i++){
            JSONObject row=rows.getJSONObject(i);
            if(music && !"notExplicit".equalsIgnoreCase(row.optString("trackExplicitness"))) continue;
            if(!music && !Set.of("G","PG","U","U/A 7+","TV-G","TV-Y","TV-Y7","TV-PG").contains(row.optString("contentAdvisoryRating")))continue;
            String title=row.optString("trackName",row.optString("collectionName"));
            String link=row.optString("trackViewUrl",row.optString("collectionViewUrl"));
            if(title.isBlank()||!link.startsWith("https://"))continue;
            picks.add(new Pick(title,row.optString("artistName")+" · "+row.optString("primaryGenreName")+" · Apple catalogue",link));
        }
        return picks;
    }
    private static List<Pick> screen(String type,String mood,String mode,String region,String token)throws Exception {
        // Family genre is intentional for a general-audience test; adult titles are excluded.
        String path=type.equals("tv")?"tv":"movie";
        String term=MoodLogic.term(mood,mode,false);
        String extra=term.contains("comedy")?"%2C35":term.contains("drama")?"%2C18":term.contains("animation")?"%2C16":"";
        String endpoint="https://api.themoviedb.org/3/discover/"+path+"?include_adult=false&with_genres=10751"+extra+"&sort_by=popularity.desc&language=en-US";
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
            picks.add(new Pick(row.optString(path.equals("tv")?"name":"title"),details,link));
        }
        return picks;
    }
    static List<Pick> offline(String type,String mood){
        if(type.equals("music"))return List.of(new Pick(mood.equals("Happy")?"Upbeat instrumental":"Gentle piano","Offline suggestion · availability not verified",""));
        if(type.equals("tv"))return List.of(new Pick("Bluey","Offline family TV suggestion · availability not verified",""));
        return List.of(new Pick(mood.equals("Sad")?"Inside Out":"Finding Nemo","Offline family film suggestion · availability not verified",""));
    }
}
