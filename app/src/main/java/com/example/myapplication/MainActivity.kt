package com.example.mydiary

import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextRange
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.TextFieldValue
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.view.WindowCompat
import kotlinx.coroutines.launch
import java.time.DayOfWeek
import java.time.LocalDate
import java.time.YearMonth
import java.time.format.DateTimeFormatter
import java.util.Locale
import java.util.UUID

private val bg = Color(0xFF0B0B0F)
private val panel = Color(0xFF14141A)
private val accent = Color(0xFF5AA9FF)
private val muted = Color(0xFF9A9AAB)

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        WindowCompat.setDecorFitsSystemWindows(window, false)
        window.statusBarColor = android.graphics.Color.rgb(11, 11, 15)
        window.navigationBarColor = android.graphics.Color.rgb(11, 11, 15)
        setContent {
            MaterialTheme(colorScheme = darkColorScheme(primary = accent, background = bg, surface = panel, onBackground = Color(0xFFECECF1), onSurface = Color(0xFFECECF1), secondary = Color(0xFF4CD7A0))) {
                DiaryScreen(DiaryDatabase.get(this).entries()) { export ->
                    val body = export.sortedBy { it.epochDay }.joinToString("\n\n") {
                        LocalDate.ofEpochDay(it.epochDay).toString() + " — " + it.title + "\n" + it.bodyMarkdown
                    }
                    val intent = Intent(Intent.ACTION_SEND).setType("text/plain")
                        .putExtra(Intent.EXTRA_SUBJECT, "My Diary export")
                        .putExtra(Intent.EXTRA_TEXT, body)
                    startActivity(Intent.createChooser(intent, "Export diary"))
                }
            }
        }
    }
}

private enum class Screen { Calendar, Timeline, Insights, More }

@Composable
private fun DiaryScreen(dao: EntryDao, export: (List<DiaryEntry>) -> Unit) {
    val entries by dao.observeEntries().collectAsState(emptyList())
    val scope = rememberCoroutineScope()
    var page by remember { mutableStateOf(Screen.Calendar) }
    var month by remember { mutableStateOf(YearMonth.now()) }
    var selected by remember { mutableStateOf(LocalDate.now()) }
    var editing by remember { mutableStateOf<DiaryEntry?>(null) }
    var editorDate by remember { mutableStateOf(LocalDate.now()) }
    var query by remember { mutableStateOf("") }
    var trashOpen by remember { mutableStateOf(false) }

    if (editing != null) {
        Editor(editing!!, editorDate,
            onDateChange = { editorDate = it },
            onSave = { title, body, mood ->
                val old = editing!!
                scope.launch {
                    dao.save(old.copy(epochDay = editorDate.toEpochDay(), title = title, bodyMarkdown = body, mood = mood))
                    editing = null
                }
            },
            onCancel = { editing = null },
            onDelete = { scope.launch { dao.moveToTrash(editing!!.id); editing = null } }
        )
        return
    }

    Scaffold(
        containerColor = bg,
        contentWindowInsets = WindowInsets(0),
        topBar = {
            Row(Modifier.fillMaxWidth().padding(horizontal = 20.dp, vertical = 14.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.SpaceBetween) {
                Column {
                    Text("MY DIARY", color = muted, fontSize = 12.sp, letterSpacing = 2.sp)
                    Text(if (page == Screen.Calendar) month.format(DateTimeFormatter.ofPattern("MMMM yyyy")) else page.name, fontSize = 25.sp, fontWeight = FontWeight.Bold)
                }
                if (page == Screen.Calendar) {
                    TextButton(onClick = { month = YearMonth.now(); selected = LocalDate.now() }) { Text("Today") }
                }
            }
        },
        bottomBar = {
            NavigationBar(containerColor = panel) {
                Screen.entries.forEach { s -> NavigationBarItem(
                    selected = page == s, onClick = { page = s },
                    icon = { Text(when (s) { Screen.Calendar -> "▦"; Screen.Timeline -> "≡"; Screen.Insights -> "◌"; Screen.More -> "•••" }) },
                    label = { Text(s.name) }
                ) }
            }
        },
        floatingActionButton = {
            if (page == Screen.Calendar || page == Screen.Timeline) FloatingActionButton(onClick = {
                editorDate = if (page == Screen.Calendar) selected else LocalDate.now()
                editing = DiaryEntry(UUID.randomUUID().toString(), editorDate.toEpochDay(), System.currentTimeMillis(), "", "")
            }, containerColor = accent, contentColor = Color.Black) { Text("+", fontSize = 28.sp) }
        }
    ) { inset ->
        when (page) {
            Screen.Calendar -> CalendarPage(Modifier.padding(inset), month, selected, entries,
                previous = { month = month.minusMonths(1) }, next = { month = month.plusMonths(1) },
                choose = { day ->
                    selected = day
                    val found = entries.firstOrNull { it.epochDay == day.toEpochDay() }
                    editorDate = day
                    if (found == null) editing = DiaryEntry(UUID.randomUUID().toString(), day.toEpochDay(), System.currentTimeMillis(), "", "")
                    else editing = found
                })
            Screen.Timeline -> Column(Modifier.padding(inset).fillMaxSize()) {
                OutlinedTextField(query, { query = it }, Modifier.fillMaxWidth().padding(horizontal = 16.dp), placeholder = { Text("Search entries") }, singleLine = true)
                val found by dao.search(query).collectAsState(entries)
                LazyColumn(contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    items(found, key = { it.id }) { item ->
                        EntryTile(item, onClick = { editing = item; editorDate = LocalDate.ofEpochDay(item.epochDay) }, onFavorite = {
                            scope.launch { dao.save(item.copy(isFavorite = !item.isFavorite)) }
                        }, onDelete = { scope.launch { dao.moveToTrash(item.id) } })
                    }
                }
            }
            Screen.Insights -> Insights(Modifier.padding(inset), entries)
            Screen.More -> Column(Modifier.padding(inset).padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Text("Your diary, your way", color = muted)
                ActionCard("Export entries", "Share a text export of your saved entries") { export(entries) }
                ActionCard("Trash", "Restore or permanently remove deleted entries") { trashOpen = true }
                ActionCard("Private and offline", "Entries are stored on this device. Cloud sync is not configured.") {}
                ActionCard("About My Diary", "A quiet place to keep everyday memories.") {}
            }
        }
    }

    if (trashOpen) {
        val deleted by dao.observeTrash().collectAsState(emptyList())
        AlertDialog(onDismissRequest = { trashOpen = false }, title = { Text("Trash") },
            text = { Column { if (deleted.isEmpty()) Text("Trash is empty.", color = muted)
                deleted.forEach { item -> Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(item.title.ifBlank { "Untitled entry" }, Modifier.weight(1f))
                    TextButton(onClick = { scope.launch { dao.restore(item.id) } }) { Text("Restore") }
                    TextButton(onClick = { scope.launch { dao.deletePermanently(item.id) } }) { Text("Delete") }
                } }
            } }, confirmButton = { TextButton(onClick = { trashOpen = false }) { Text("Done") } })
    }
}

@Composable
private fun CalendarPage(modifier: Modifier, month: YearMonth, selected: LocalDate, entries: List<DiaryEntry>, previous: () -> Unit, next: () -> Unit, choose: (LocalDate) -> Unit) {
    val first = month.atDay(1)
    val offset = (first.dayOfWeek.value - DayOfWeek.MONDAY.value + 7) % 7
    val size = ((offset + month.lengthOfMonth() + 6) / 7) * 7
    val marks = entries.groupBy { it.epochDay }
    Column(modifier.fillMaxSize().padding(horizontal = 16.dp)) {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            TextButton(onClick = previous) { Text("‹") }; Text("Mon  ·  Tue  ·  Wed  ·  Thu  ·  Fri  ·  Sat  ·  Sun", Modifier.padding(top = 14.dp), color = muted, fontSize = 10.sp); TextButton(onClick = next) { Text("›") }
        }
        LazyVerticalGrid(GridCells.Fixed(7), Modifier.fillMaxWidth().height(270.dp), userScrollEnabled = false) {
            items(size) { index ->
                val n = index - offset + 1
                if (n in 1..month.lengthOfMonth()) {
                    val date = month.atDay(n)
                    val count = marks[date.toEpochDay()]?.size ?: 0
                    Column(Modifier.fillMaxWidth().height(38.dp).clickable { choose(date) }, horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center) {
                        Box(Modifier.size(28.dp).background(if (date == selected) accent else Color.Transparent, CircleShape), Alignment.Center) {
                            Text(n.toString(), color = if (date == selected) Color.Black else Color.White)
                        }
                        if (count > 0) Text("•".repeat(minOf(count, 3)), color = accent, fontSize = 9.sp, lineHeight = 9.sp)
                    }
                } else Spacer(Modifier.height(38.dp))
            }
        }
        Spacer(Modifier.height(12.dp))
        Text("Selected date", color = muted, fontSize = 13.sp)
        Text(selected.format(DateTimeFormatter.ofPattern("EEEE, d MMMM", Locale.getDefault())), fontWeight = FontWeight.SemiBold, fontSize = 20.sp)
        val daily = marks[selected.toEpochDay()].orEmpty()
        if (daily.isEmpty()) Text("No entries for this day. Tap a date or + to write.", Modifier.padding(vertical = 18.dp), color = muted)
        else daily.forEach { EntryTile(it, onClick = { choose(selected) }, onFavorite = {}, onDelete = {}) }
        val streak = streak(entries)
        if (streak > 0) Text("✦  " + streak + "-day writing streak", color = accent, modifier = Modifier.padding(vertical = 10.dp))
        val memory = entries.firstOrNull {
            val d = LocalDate.ofEpochDay(it.epochDay)
            d.month == selected.month && d.dayOfMonth == selected.dayOfMonth && d.year < selected.year
        }
        if (memory != null) ActionCard("On this day", LocalDate.ofEpochDay(memory.epochDay).year.toString() + " · " + memory.title.ifBlank { "A diary entry" }) {}
        if (entries.isEmpty()) Text("Your diary is ready when you are.", Modifier.padding(top = 10.dp), color = muted)
    }
}

@Composable
private fun EntryTile(item: DiaryEntry, onClick: () -> Unit, onFavorite: () -> Unit, onDelete: () -> Unit) {
    Card(Modifier.fillMaxWidth().clickable(onClick = onClick), colors = CardDefaults.cardColors(containerColor = panel), shape = RoundedCornerShape(16.dp)) {
        Column(Modifier.padding(14.dp)) {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                Text(LocalDate.ofEpochDay(item.epochDay).format(DateTimeFormatter.ofPattern("EEE, d MMM")), color = muted, fontSize = 12.sp)
                Row { TextButton(onClick = onFavorite) { Text(if (item.isFavorite) "★" else "☆") }; TextButton(onClick = onDelete) { Text("×") } }
            }
            Text(item.title.ifBlank { item.bodyMarkdown.take(36).ifBlank { "Untitled entry" } }, fontWeight = FontWeight.SemiBold, fontSize = 17.sp)
            Text(Markdown.toAnnotatedString(item.bodyMarkdown), maxLines = 2, color = muted, modifier = Modifier.padding(top = 4.dp))
        }
    }
}

@Composable
private fun Editor(item: DiaryEntry, date: LocalDate, onDateChange: (LocalDate) -> Unit, onSave: (String, String, Int?) -> Unit, onCancel: () -> Unit, onDelete: () -> Unit) {
    var title by remember(item.id) { mutableStateOf(item.title) }
    var body by remember(item.id) { mutableStateOf(TextFieldValue(item.bodyMarkdown)) }
    var mood by remember(item.id) { mutableStateOf(item.mood) }
    Column(Modifier.fillMaxSize().background(bg).imePadding().padding(horizontal = 18.dp, vertical = 10.dp)) {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
            TextButton(onClick = onCancel) { Text("‹ Back") }
            Row(verticalAlignment = Alignment.CenterVertically) {
                TextButton(onClick = { onDateChange(date.minusDays(1)) }) { Text("‹") }
                Text(date.format(DateTimeFormatter.ofPattern("d MMM yyyy")), color = muted)
                TextButton(onClick = { onDateChange(date.plusDays(1)) }) { Text("›") }
            }
            TextButton(onClick = { onSave(title.trim(), body.text, mood) }) { Text("Save", fontWeight = FontWeight.Bold) }
        }
        OutlinedTextField(title, { title = it.take(120) }, Modifier.fillMaxWidth().padding(top = 8.dp), placeholder = { Text("Title") }, singleLine = true)
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text("Mood", color = muted)
            listOf("😞", "🙁", "😐", "🙂", "😄").forEachIndexed { index, face ->
                Text(face, Modifier.clickable { mood = index + 1 }.padding(6.dp), fontSize = 22.sp)
            }
        }
        Row {
            TextButton(onClick = { body = format(body, "**") }) { Text("B", fontWeight = FontWeight.Bold) }
            TextButton(onClick = { body = format(body, "*") }) { Text("I", fontStyle = FontStyle.Italic) }
        }
        OutlinedTextField(body, { body = it }, Modifier.fillMaxWidth().weight(1f), placeholder = { Text("What happened today?") }, shape = RoundedCornerShape(12.dp))
        val words = body.text.trim().split(Regex("\\s+")).count { it.isNotBlank() }
        Text(words.toString() + " words · " + body.text.length + " characters", Modifier.padding(vertical = 8.dp), color = muted, fontSize = 12.sp)
        if (item.bodyMarkdown.isNotEmpty() || item.title.isNotEmpty()) TextButton(onClick = onDelete) { Text("Move to Trash", color = Color(0xFFFF6B6B)) }
    }
}

private fun format(value: TextFieldValue, marker: String): TextFieldValue {
    val start = value.selection.min; val end = value.selection.max
    if (start == end) return value
    val next = Markdown.toggle(value.text, start, end, marker)
    return TextFieldValue(next, TextRange(start, end))
}

@Composable
private fun Insights(modifier: Modifier, entries: List<DiaryEntry>) {
    val words = entries.sumOf { it.bodyMarkdown.trim().split(Regex("\\s+")).count(String::isNotBlank) }
    val days = entries.map { it.epochDay }.distinct().size
    Column(modifier.fillMaxSize().padding(18.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Text("Your writing at a glance", color = muted)
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            Metric("Entries", entries.size.toString(), Modifier.weight(1f)); Metric("Words", words.toString(), Modifier.weight(1f))
        }
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            Metric("Days written", days.toString(), Modifier.weight(1f)); Metric("Current streak", streak(entries).toString(), Modifier.weight(1f))
        }
        Text("Recent months", fontWeight = FontWeight.SemiBold, modifier = Modifier.padding(top = 12.dp))
        entries.groupBy { LocalDate.ofEpochDay(it.epochDay).withDayOfMonth(1) }.toSortedMap(compareByDescending { it }).entries.take(6).forEach { (m, list) ->
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                Text(m.format(DateTimeFormatter.ofPattern("MMMM yyyy")))
                Text(list.size.toString() + " entries", color = accent)
            }
        }
        if (entries.isEmpty()) Text("Insights grow as you write.", color = muted)
    }
}

@Composable
private fun Metric(label: String, value: String, modifier: Modifier) {
    Card(modifier, colors = CardDefaults.cardColors(containerColor = panel)) {
        Column(Modifier.padding(16.dp)) { Text(label, color = muted); Text(value, fontSize = 24.sp, fontWeight = FontWeight.Bold) }
    }
}

@Composable
private fun ActionCard(title: String, text: String, action: () -> Unit) {
    Card(Modifier.fillMaxWidth().clickable(onClick = action), colors = CardDefaults.cardColors(containerColor = panel)) {
        Column(Modifier.padding(16.dp)) { Text(title, fontWeight = FontWeight.SemiBold); Text(text, color = muted, fontSize = 13.sp, modifier = Modifier.padding(top = 4.dp)) }
    }
}

private fun streak(entries: List<DiaryEntry>): Int {
    val days = entries.map { it.epochDay }.toSet()
    var day = LocalDate.now().toEpochDay()
    if (day !in days && day - 1 in days) day--
    var result = 0
    while (day - result in days) result++
    return result
}
