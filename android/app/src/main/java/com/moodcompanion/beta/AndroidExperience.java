package com.moodcompanion.beta;

import java.time.*;
import java.util.*;
import java.util.regex.*;

/** Pure mobile presentation and mood-history rules, independent of device sensors. */
final class AndroidExperience {
    static final String[] MOODS = {"Happy","Sad","Angry","Fearful","Surprised","Disgusted","Neutral"};
    static final String[] PAGES = {"Home","Live monitor","Movies & TV","Music","Activities","Assistant","Journal","Saved","Settings"};
    static final Map<String,Integer> COLORS = Map.of(
        "Happy",0xffffc767,"Sad",0xff8abfff,"Angry",0xfff99791,"Fearful",0xffa8a4fc,
        "Surprised",0xffffa36b,"Disgusted",0xff86d4aa,"Neutral",0xffbeb6ff,"Uncertain",0xffbdc5ce);
    record Activity(String title, String detail) {}
    record CheckIn(long time, String mood, String source, String note) {}

    static int accent(String mood, boolean adaptive) {
        return COLORS.getOrDefault(adaptive ? mood : "Neutral", COLORS.get("Uncertain"));
    }
    static String reportedMood(String input) {
        // Only direct first-person statements qualify; a question or negation does not.
        String normalized=input.toLowerCase(Locale.ROOT).replace('’','\'').trim();
        Matcher matcher=Pattern.compile("^(?:i(?: am|'m) feeling|i feel|i(?: am|'m)|my mood is)\\s+(?:very |a bit |really )?(happy|sad|angry|fearful|scared|surprised|disgusted|neutral|calm)(?=\\s*(?:$|[.!;,]))").matcher(normalized);
        if(!matcher.find() || normalized.contains("?")) return "";
        String mood=matcher.group(1);
        if(mood.equals("scared")) return "Fearful";
        if(mood.equals("calm")) return "Neutral";
        return mood.substring(0,1).toUpperCase(Locale.ROOT)+mood.substring(1);
    }
    static List<Activity> activities(String mood, String mode, int rotation) {
        List<Activity> choices=new ArrayList<>();
        String context=mode.equals("Change")?"Happy":mode.equals("Surprise")?"Uncertain":mood;
        switch(context) {
            case "Sad","Fearful" -> {
                choices.add(new Activity("A quiet creative break","Spend a few minutes drawing, writing or making something."));
                choices.add(new Activity("Connect with someone you trust","Share how your day is going, if you feel comfortable."));
            }
            case "Angry","Disgusted" -> {
                choices.add(new Activity("Take a short pause","Step away and choose a calming activity."));
                choices.add(new Activity("Tidy a small space","Pick a manageable corner, without rushing."));
            }
            case "Happy","Surprised" -> {
                choices.add(new Activity("Try a creative challenge","Draw a scene, make a short story or learn something new."));
                choices.add(new Activity("Share a positive moment","Send a friendly message to someone you know."));
            }
            default -> {
                choices.add(new Activity("Explore a new hobby","Try a small puzzle, craft or creative idea."));
                choices.add(new Activity("Read something interesting","Choose a story, comic or topic you enjoy."));
            }
        }
        choices.add(new Activity("Take a screen break","Look away from the screen and relax for a few minutes."));
        choices.add(new Activity("Write a short journal entry","Note something you noticed today."));
        choices.add(new Activity("Listen to a favourite track","Open the music tab and choose a track you enjoy."));
        Collections.rotate(choices,-Math.floorMod(rotation,choices.size()));
        return choices.subList(0,3);
    }
    static boolean validMood(String mood) { return COLORS.containsKey(mood) && !mood.equals("Uncertain"); }
    static boolean shouldLog(List<CheckIn> entries, CheckIn next) {
        if(!validMood(next.mood())) return false;
        if(entries.isEmpty()) return true;
        // Avoid filling the journal with repeated automatic snapshots. Explicit check-ins bypass this.
        CheckIn last=entries.get(entries.size()-1);
        return !last.source().equals(next.source()) || !last.mood().equals(next.mood())
            || next.time()-last.time()>=600_000;
    }
    static int[][] weekCounts(List<CheckIn> entries, LocalDate today, ZoneId zone, String source) {
        int[][] counts=new int[7][MOODS.length];
        for(CheckIn entry:entries) {
            if(!source.equals("All sources")&&!source.equals(entry.source()))continue;
            long day=java.time.temporal.ChronoUnit.DAYS.between(today.minusDays(6),
                Instant.ofEpochMilli(entry.time()).atZone(zone).toLocalDate());
            if(day<0||day>=7)continue;
            int mood=Arrays.asList(MOODS).indexOf(entry.mood());
            if(mood>=0)counts[(int)day][mood]++;
        }
        return counts;
    }
}
