package com.example.mydiary

import androidx.compose.ui.text.font.FontStyle
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class MarkdownTest {
    @Test fun boldAndItalicAreRenderedAsAnnotatedText() {
        val rendered = Markdown.toAnnotatedString("A **bold** and *italic* word")
        assertEquals("A bold and italic word", rendered.text)
        assertTrue(rendered.spanStyles.any { it.item.fontWeight?.weight == 700 })
        assertTrue(rendered.spanStyles.any { it.item.fontStyle == FontStyle.Italic })
    }

    @Test fun boldItalicAndNewlinesSurviveRendering() {
        val rendered = Markdown.toAnnotatedString("***bright***\nsecond line 😀")
        assertEquals("bright\nsecond line 😀", rendered.text)
        assertTrue(rendered.spanStyles.any { it.item.fontWeight?.weight == 700 && it.item.fontStyle == FontStyle.Italic })
    }

    @Test fun escapedAsterisksRemainLiteral() {
        assertEquals("literal * mark", Markdown.toAnnotatedString("literal \\* mark").text)
    }

    @Test fun toggleWrapsAndUnwrapsSelection() {
        assertEquals("**word**", Markdown.toggle("word", 0, 4, "**"))
        assertEquals("word", Markdown.toggle("**word**", 2, 6, "**"))
    }
}
