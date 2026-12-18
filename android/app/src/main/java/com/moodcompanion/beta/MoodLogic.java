package com.moodcompanion.beta;
import java.util.Locale;

final class MoodLogic {
    static final String[] LABELS = {"Angry", "Disgusted", "Fearful", "Happy", "Neutral", "Sad", "Surprised"};
    private final double[] smoothed = new double[7];
    private int count;
    void reset() { java.util.Arrays.fill(smoothed, 0); count = 0; }
    String update(double[] scores) {
        if (scores.length != 7) { reset(); return "Uncertain"; }
        for (int i=0;i<7;i++) smoothed[i] = count == 0 ? scores[i] : .65*smoothed[i]+.35*scores[i];
        count++;
        int best=0; double next=0;
        for(int i=1;i<7;i++) if(smoothed[i]>smoothed[best]) best=i;
        for(int i=0;i<7;i++) if(i!=best) next=Math.max(next,smoothed[i]);
        return count>=3 && smoothed[best]>=.55 && smoothed[best]-next>=.15 ? LABELS[best] : "Uncertain";
    }
    static String term(String mood, String mode, boolean music) {
        if ("Surprise".equals(mode)) mood="Uncertain";
        if ("Change".equals(mode)) mood="Happy";
        switch(mood) {
            case "Happy": return music?"upbeat instrumental":"family comedy";
            case "Sad": return music?"gentle piano":"family drama";
            case "Angry": case "Fearful": case "Disgusted": return music?"calm instrumental":"family animation";
            case "Surprised": return music?"soundtrack":"family adventure";
            default: return music?"acoustic instrumental":"family";
        }
    }
    static boolean wakeMatches(String heard,String phrase) {
        return normalize(heard).equals(normalize(phrase)) && !normalize(phrase).isEmpty();
    }
    static String normalize(String text) {
        return text.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9 ]","").trim().replaceAll(" +"," ");
    }
}
