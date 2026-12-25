package com.pootu.vault;

import static org.junit.Assert.assertEquals;

import org.junit.Test;

public class PootuFilesPluginTest {

    @Test
    public void sanitizeFilename_stripsTraversalAndInvalidChars() {
        assertEquals("passwd", PootuFilesPlugin.sanitizeFilename("../../etc/passwd"));
        assertEquals(".env.prod", PootuFilesPlugin.sanitizeFilename("C:\\secrets\\.env.prod"));
        assertEquals("export", PootuFilesPlugin.sanitizeFilename(".."));
        assertEquals("export", PootuFilesPlugin.sanitizeFilename("."));
        assertEquals("export", PootuFilesPlugin.sanitizeFilename("   "));
        assertEquals("export", PootuFilesPlugin.sanitizeFilename(null));
        assertEquals("a_b_c.env", PootuFilesPlugin.sanitizeFilename("a:b*c.env"));
        assertEquals("pootu-backup-20261225-r3.pootu", PootuFilesPlugin.sanitizeFilename("pootu-backup-20261225-r3.pootu"));
    }
}
