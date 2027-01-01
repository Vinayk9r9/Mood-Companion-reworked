package com.moodcompanion.beta;

import java.time.*;
import java.util.*;
import org.junit.Test;
import static org.junit.Assert.*;

public class AndroidExperienceTest {
    @Test public void pagesExposeAllCoreFeatures(){
        assertEquals(9,AndroidExperience.PAGES.length);
        assertTrue(Arrays.asList(AndroidExperience.PAGES).containsAll(List.of("Assistant","Music","Journal","Saved","Settings","Activities")));
    }
    @Test public void directMoodReportsOnly(){
        assertEquals("Sad",AndroidExperience.reportedMood("I feel sad, recommend a movie"));
        assertEquals("Happy",AndroidExperience.reportedMood("I'm happy."));
        assertEquals("Fearful",AndroidExperience.reportedMood("I am scared"));
        assertEquals("",AndroidExperience.reportedMood("Do I feel sad?"));
        assertEquals("",AndroidExperience.reportedMood("I am not sad"));
        assertEquals("",AndroidExperience.reportedMood("Play happy music"));
    }
    @Test public void palettesAndActivityRotation(){
        assertNotEquals(AndroidExperience.accent("Sad",true),AndroidExperience.accent("Happy",true));
        assertEquals(AndroidExperience.accent("Sad",false),AndroidExperience.accent("Happy",false));
        assertEquals(AndroidExperience.activities("Sad","Change",0),AndroidExperience.activities("Happy","Match",0));
        assertNotEquals(AndroidExperience.activities("Happy","Match",0),AndroidExperience.activities("Happy","Match",1));
        assertEquals(3,AndroidExperience.activities("Sad","Match",0).size());
    }
    @Test public void journalCategoriesAndDeduplication(){
        ZoneId zone=ZoneId.of("UTC");LocalDate today=LocalDate.of(2026,12,20);
        long now=today.atStartOfDay(zone).toInstant().toEpochMilli();
        var camera=new AndroidExperience.CheckIn(now,"Sad","Camera estimate","");
        var self=new AndroidExperience.CheckIn(now,"Happy","Self report","");
        assertFalse(AndroidExperience.shouldLog(List.of(camera),new AndroidExperience.CheckIn(now+100,"Sad","Camera estimate","")));
        assertTrue(AndroidExperience.shouldLog(List.of(camera),self));
        assertFalse(AndroidExperience.shouldLog(List.of(),new AndroidExperience.CheckIn(now,"Uncertain","Camera estimate","")));
        int[][] counts=AndroidExperience.weekCounts(List.of(camera,self),today,zone,"All sources");
        assertEquals(1,counts[6][0]);assertEquals(1,counts[6][1]);assertEquals(0,Arrays.stream(counts[0]).sum());
        assertEquals(0,AndroidExperience.weekCounts(List.of(camera,self),today,zone,"Self report")[6][1]);
    }
}
