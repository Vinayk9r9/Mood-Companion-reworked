package com.moodcompanion.beta;
import org.junit.Test;
import static org.junit.Assert.*;
public class MoodLogicTest {
    @Test public void uncertainUntilStable() {
        MoodLogic logic=new MoodLogic();
        double[] happy={0,0,0,.9,.1,0,0};
        assertEquals("Uncertain",logic.update(happy));
        assertEquals("Uncertain",logic.update(happy));
        assertEquals("Happy",logic.update(happy));
        logic.reset();
        double[] mixed={0,0,0,.49,.51,0,0};
        for(int i=0;i<5;i++)assertEquals("Uncertain",logic.update(mixed));
    }
    @Test public void wakeRequiresExactNormalizedPhrase(){
        assertTrue(MoodLogic.wakeMatches("HEY Miku!","hey miku"));
        assertFalse(MoodLogic.wakeMatches("Hello Michael","Hey Miku"));
        assertFalse(MoodLogic.wakeMatches("",""));
    }
    @Test public void moodMatchingAndChange(){
        assertEquals("gentle piano",MoodLogic.term("Sad","Match",true));
        assertEquals("upbeat instrumental",MoodLogic.term("Sad","Change",true));
        assertEquals("acoustic instrumental",MoodLogic.term("Sad","Surprise",true));
    }
}
