package com.znect.filebridge;

import org.junit.Test;
import java.util.*;
import static org.junit.Assert.*;

public class TransferRulesTest {
    @Test public void sanitizeNames(){
        assertEquals("file",TransferRules.safeName(null));
        assertEquals("file",TransferRules.safeName(".."));
        assertEquals("file",TransferRules.safeName("   "));
        assertEquals("a_b_c_.apk",TransferRules.safeName("a/b\\c\n.apk"));
        assertEquals("Жнец.apk",TransferRules.safeName("Жнец.apk"));
    }
    @Test public void repoValidation(){
        assertTrue(TransferRules.validRepo("Znect-god/znect-build"));
        assertFalse(TransferRules.validRepo(null));
        assertFalse(TransferRules.validRepo("../repo"));
        assertFalse(TransferRules.validRepo("owner/.."));
        assertFalse(TransferRules.validRepo("https://github.com/owner/repo"));
        assertFalse(TransferRules.validRepo("owner/repo?token=secret"));
        assertFalse(TransferRules.validRepo("owner/repo/extra"));
    }
    @Test public void caseInsensitiveConflict()throws Exception{
        Set<String> existing=new HashSet<>(Arrays.asList("forge.apk","forge (1).apk"));
        assertEquals("Forge (2).APK",TransferRules.uniqueName("Forge.APK",existing));
        assertEquals("clockwork.apk",TransferRules.uniqueName("clockwork.apk",existing));
        assertEquals(".env (1)",TransferRules.uniqueName(".env",Collections.singleton(".env")));
    }
    @Test public void categoryRules(){
        assertEquals("APK",TransferRules.category("app.APK"));
        assertEquals("Archives",TransferRules.category("source.tar.gz"));
        assertEquals("Documents",TransferRules.category("notes.pdf"));
        assertEquals("Images",TransferRules.category("icon.PNG"));
        assertEquals("Source",TransferRules.category("Main.java"));
        assertEquals("Other",TransferRules.category(".env"));
        assertEquals("Other",TransferRules.category(null));
    }
    @Test public void dedupIsScoped(){
        String key=TransferRules.syncKey("Owner/Repo","folder-A",10,100,"sha256:a");
        assertEquals(key,TransferRules.syncKey("owner/repo","folder-A",10,100,"sha256:a"));
        assertNotEquals(key,TransferRules.syncKey("owner/repo","folder-B",10,100,"sha256:a"));
        assertNotEquals(key,TransferRules.syncKey("owner/repo","folder-A",11,100,"sha256:a"));
        assertNotEquals(key,TransferRules.syncKey("owner/repo","folder-A",10,101,"sha256:a"));
        assertNotEquals(key,TransferRules.syncKey("owner/repo","folder-A",10,100,"sha256:b"));
    }
}
