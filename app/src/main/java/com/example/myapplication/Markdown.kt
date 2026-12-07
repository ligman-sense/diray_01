package com.example.mydiary

import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.buildAnnotatedString

object Markdown {
    fun toAnnotatedString(markdown: String): AnnotatedString = buildAnnotatedString {
        val token = Regex("\\*\\*\\*([^*]+)\\*\\*\\*|\\*\\*([^*]+)\\*\\*|\\*([^*]+)\\*")
        var cursor = 0
        token.findAll(markdown).forEach { match ->
            append(unescape(markdown.substring(cursor, match.range.first)))
            val value = match.groupValues.drop(1).firstOrNull { it.isNotEmpty() }.orEmpty()
            val style = when {
                match.groupValues[1].isNotEmpty() -> SpanStyle(fontWeight = FontWeight.Bold, fontStyle = FontStyle.Italic)
                match.groupValues[2].isNotEmpty() -> SpanStyle(fontWeight = FontWeight.Bold)
                else -> SpanStyle(fontStyle = FontStyle.Italic)
            }
            pushStyle(style)
            append(value)
            pop()
            cursor = match.range.last + 1
        }
        append(unescape(markdown.substring(cursor)))
    }

    fun toggle(markdown: String, start: Int, end: Int, marker: String): String {
        if (start < 0 || end < start || end > markdown.length || start == end) return markdown
        val selected = markdown.substring(start, end)
        val wrappedAtSelection = start >= marker.length && end + marker.length <= markdown.length &&
            markdown.substring(start - marker.length, start) == marker &&
            markdown.substring(end, end + marker.length) == marker
        return when {
            wrappedAtSelection -> markdown.removeRange(end, end + marker.length).removeRange(start - marker.length, start)
            selected.startsWith(marker) && selected.endsWith(marker) && selected.length >= marker.length * 2 ->
                markdown.removeRange(end - marker.length, end).removeRange(start, start + marker.length)
            else -> markdown.replaceRange(end, end, marker).replaceRange(start, start, marker)
        }
    }

    private fun unescape(value: String): String = value.replace(Regex("""\\\*"""), "*")
}
