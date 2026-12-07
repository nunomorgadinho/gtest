package com.eusou.app

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.ExitToApp
import androidx.compose.material.icons.filled.*
import androidx.compose.material.icons.outlined.FavoriteBorder
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.concurrent.TimeUnit

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        setContent { EuSouTheme { App() } }
    }
}

// ---------------- Tema ----------------

private val Roxo = Color(0xFF6A4FB6)
private val Rosa = Color(0xFFFF7A9A)

@Composable
fun EuSouTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = lightColorScheme(
            primary = Roxo,
            onPrimary = Color.White,
            primaryContainer = Color(0xFFE9DDFF),
            onPrimaryContainer = Color(0xFF22005D),
            secondary = Rosa,
            secondaryContainer = Color(0xFFFFD9E0),
            onSecondaryContainer = Color(0xFF3F0017),
            background = Color(0xFFF7F2FA),
            surface = Color(0xFFF7F2FA),
            surfaceVariant = Color(0xFFEDE6F5),
        ),
        content = content,
    )
}

// ---------------- Categorias e humores ----------------

data class Kind(val key: String, val emoji: String, val prompt: String)

val KINDS = listOf(
    Kind("Eu sou", "🌱", "Eu sou alguém que…"),
    Kind("Eu sinto", "💭", "Hoje sinto que…"),
    Kind("Eu gosto", "💜", "Gosto muito de…"),
    Kind("Eu sonho", "✨", "Um dia quero…"),
    Kind("Eu lembro", "📷", "Lembro-me de quando…"),
    Kind("Eu agradeço", "🙏", "Hoje agradeço por…"),
)

fun kindOf(key: String) = KINDS.firstOrNull { it.key == key } ?: KINDS.first()

val MOODS = listOf("😄", "🙂", "😌", "😐", "😔", "😢", "😡", "🥰")

private val dateFmt = SimpleDateFormat("d 'de' MMMM 'de' yyyy, HH:mm", Locale("pt", "PT"))
fun fmtDate(ms: Long): String = dateFmt.format(Date(ms))

// ---------------- Navegação ----------------

sealed interface Screen {
    data object Home : Screen
    data class Editor(val entry: Entry?) : Screen
    data object Profile : Screen
}

@Composable
fun App() {
    val context = LocalContext.current
    val db = remember { Db(context.applicationContext) }
    val session = remember { Session(context.applicationContext) }
    var user by remember { mutableStateOf(session.userId?.let { db.user(it) }) }

    val current = user
    if (current == null) {
        AuthScreen(db) { u ->
            session.userId = u.id
            user = u
        }
        return
    }

    var screen by remember(current.id) { mutableStateOf<Screen>(Screen.Home) }
    var entries by remember(current.id) { mutableStateOf(db.entries(current.id)) }
    fun reload() { entries = db.entries(current.id) }

    BackHandler(enabled = screen != Screen.Home) { screen = Screen.Home }

    when (val s = screen) {
        Screen.Home -> HomeScreen(
            user = current,
            entries = entries,
            onNew = { screen = Screen.Editor(null) },
            onOpen = { screen = Screen.Editor(it) },
            onToggleFav = { db.setFavorite(current.id, it.id, !it.favorite); reload() },
            onProfile = { screen = Screen.Profile },
        )
        is Screen.Editor -> EditorScreen(
            entry = s.entry,
            onBack = { screen = Screen.Home },
            onSave = { kind, title, body, mood, fav ->
                db.saveEntry(current.id, s.entry?.id, kind, title, body, mood, fav)
                reload(); screen = Screen.Home
            },
            onDelete = {
                s.entry?.let { db.deleteEntry(current.id, it.id) }
                reload(); screen = Screen.Home
            },
        )
        Screen.Profile -> ProfileScreen(
            db = db,
            user = current,
            entries = entries,
            onBack = { screen = Screen.Home },
            onUserChanged = { user = db.user(current.id) },
            onLogout = { session.userId = null; user = null },
        )
    }
}

// ---------------- Entrar / Criar conta ----------------

@Composable
fun AuthScreen(db: Db, onLoggedIn: (User) -> Unit) {
    var registering by remember { mutableStateOf(db.allUsers().isEmpty()) }
    var name by remember { mutableStateOf("") }
    var username by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var confirm by remember { mutableStateOf("") }
    var question by remember { mutableStateOf("") }
    var answer by remember { mutableStateOf("") }
    var forgot by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    var accounts by remember { mutableStateOf(db.allUsers()) }
    var toDelete by remember { mutableStateOf<User?>(null) }

    fun submit() {
        error = null
        val u = username.trim()
        if (registering) {
            when {
                name.isBlank() -> { error = "Diz-nos o teu nome."; return }
                !Regex("^[A-Za-z0-9._-]{3,20}$").matches(u) -> {
                    error = "O utilizador deve ter 3 a 20 letras, números, . _ ou -"; return
                }
                password.length < 6 -> { error = "A palavra-passe precisa de pelo menos 6 caracteres."; return }
                password != confirm -> { error = "As palavras-passe não coincidem."; return }
                question.isBlank() -> { error = "Escreve uma pergunta de segurança."; return }
                answer.isBlank() -> { error = "Escreve a resposta à tua pergunta."; return }
                db.usernameExists(u) -> { error = "Esse utilizador já existe."; return }
            }
        } else if (u.isEmpty() || password.isEmpty()) {
            error = "Preenche o utilizador e a palavra-passe."; return
        }
        busy = true
        scope.launch {
            val result = withContext(Dispatchers.Default) {
                if (registering) db.user(db.createUser(name, u, password, question, answer))
                else db.login(u, password)
            }
            busy = false
            if (result == null) error = "Utilizador ou palavra-passe errados." else onLoggedIn(result)
        }
    }

    Scaffold { pad ->
        Column(
            Modifier
                .padding(pad)
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .imePadding()
                .padding(24.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Spacer(Modifier.height(32.dp))
            Text("📖", fontSize = 56.sp)
            Text(
                "Eu sou",
                style = MaterialTheme.typography.displayMedium,
                fontWeight = FontWeight.Bold,
                color = MaterialTheme.colorScheme.primary,
            )
            Text(
                "O teu cantinho para escreveres sobre ti.",
                style = MaterialTheme.typography.bodyLarge,
                textAlign = TextAlign.Center,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            Spacer(Modifier.height(28.dp))

            TabRow(
                selectedTabIndex = if (registering) 1 else 0,
                modifier = Modifier.clip(RoundedCornerShape(12.dp)),
            ) {
                Tab(selected = !registering, onClick = { registering = false; error = null },
                    text = { Text("Entrar") })
                Tab(selected = registering, onClick = { registering = true; error = null },
                    text = { Text("Criar conta") })
            }
            Spacer(Modifier.height(20.dp))

            if (!registering && accounts.isNotEmpty()) {
                Text("Contas neste telemóvel", style = MaterialTheme.typography.labelLarge,
                    modifier = Modifier.fillMaxWidth())
                Spacer(Modifier.height(8.dp))
                LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp),
                    modifier = Modifier.fillMaxWidth()) {
                    items(accounts, key = { it.id }) { acc ->
                        FilterChip(
                            selected = username.equals(acc.username, ignoreCase = true),
                            onClick = { username = acc.username; password = "" },
                            label = { Text(acc.name) },
                            leadingIcon = { Avatar(acc.name, 24) },
                            trailingIcon = {
                                Icon(
                                    Icons.Default.Close, "Eliminar conta de ${acc.name}",
                                    modifier = Modifier.size(18.dp).clip(CircleShape)
                                        .clickable { toDelete = acc },
                                )
                            },
                        )
                    }
                }
                Spacer(Modifier.height(16.dp))
            }

            if (registering) {
                OutlinedTextField(
                    value = name, onValueChange = { name = it },
                    label = { Text("O teu nome") }, singleLine = true,
                    leadingIcon = { Icon(Icons.Default.Face, null) },
                    modifier = Modifier.fillMaxWidth(),
                )
                Spacer(Modifier.height(12.dp))
            }
            OutlinedTextField(
                value = username, onValueChange = { username = it },
                label = { Text("Utilizador") }, singleLine = true,
                leadingIcon = { Icon(Icons.Default.Person, null) },
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Ascii, imeAction = ImeAction.Next),
                modifier = Modifier.fillMaxWidth(),
            )
            Spacer(Modifier.height(12.dp))
            PasswordField(password, { password = it }, "Palavra-passe")
            if (registering) {
                Spacer(Modifier.height(12.dp))
                PasswordField(confirm, { confirm = it }, "Confirmar palavra-passe")
                Spacer(Modifier.height(20.dp))
                SecurityQuestionFields(question, { question = it }, answer, { answer = it })
            }

            error?.let {
                Spacer(Modifier.height(12.dp))
                Text(it, color = MaterialTheme.colorScheme.error)
            }
            Spacer(Modifier.height(20.dp))
            Button(
                onClick = ::submit, enabled = !busy,
                modifier = Modifier.fillMaxWidth().height(52.dp),
            ) {
                if (busy) CircularProgressIndicator(Modifier.size(22.dp), strokeWidth = 2.dp,
                    color = MaterialTheme.colorScheme.onPrimary)
                else Text(if (registering) "Criar a minha conta" else "Entrar")
            }
            if (!registering) {
                TextButton(onClick = { forgot = true; error = null }) {
                    Text("Esqueci-me da palavra-passe")
                }
            }
            Spacer(Modifier.height(16.dp))
            if (!registering && accounts.isNotEmpty()) {
                Text(
                    "Para eliminar uma conta guardada, toca no ✕ ao lado do nome.",
                    style = MaterialTheme.typography.bodySmall,
                    textAlign = TextAlign.Center,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                Spacer(Modifier.height(8.dp))
            }
            Text(
                "🔒 Tudo fica guardado só neste telemóvel. Cada conta tem a sua palavra-passe e só vê o que escreveu.",
                style = MaterialTheme.typography.bodySmall,
                textAlign = TextAlign.Center,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
    }

    toDelete?.let { acc ->
        DeleteAccountDialog(
            db, acc.id, accountName = acc.name,
            onDeleted = {
                if (username.equals(acc.username, ignoreCase = true)) { username = ""; password = "" }
                toDelete = null
                accounts = db.allUsers()
                if (accounts.isEmpty()) registering = true
            },
            onDismiss = { toDelete = null },
        )
    }
    if (forgot) {
        ForgotPasswordDialog(
            db, initialUsername = username,
            onReset = { u -> forgot = false; onLoggedIn(u) },
            onDismiss = { forgot = false },
        )
    }
}

val QUESTION_IDEAS = listOf(
    "Como se chamava o meu primeiro animal?",
    "Qual é a minha comida preferida?",
    "Em que rua cresci?",
    "Qual o nome da minha melhor amiga de infância?",
)

/** A pessoa escreve a sua própria pergunta (ou parte de uma sugestão) e a resposta. */
@Composable
fun SecurityQuestionFields(
    question: String, onQuestion: (String) -> Unit,
    answer: String, onAnswer: (String) -> Unit,
) {
    Column(Modifier.fillMaxWidth()) {
        Text("Pergunta de segurança", style = MaterialTheme.typography.titleSmall)
        Text(
            "Escolhe uma pergunta só tua. Se te esqueceres da palavra-passe, respondes a ela para criar uma nova.",
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        Spacer(Modifier.height(8.dp))
        OutlinedTextField(
            value = question, onValueChange = onQuestion,
            label = { Text("A tua pergunta") },
            leadingIcon = { Icon(Icons.Default.Info, null) },
            modifier = Modifier.fillMaxWidth(),
        )
        LazyRow(
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            contentPadding = PaddingValues(vertical = 6.dp),
        ) {
            items(QUESTION_IDEAS) { q ->
                SuggestionChip(onClick = { onQuestion(q) }, label = { Text(q) })
            }
        }
        PasswordField(answer, onAnswer, "A tua resposta")
        Text(
            "Maiúsculas e acentos não contam.",
            style = MaterialTheme.typography.labelSmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
    }
}

@Composable
fun ForgotPasswordDialog(
    db: Db, initialUsername: String, onReset: (User) -> Unit, onDismiss: () -> Unit,
) {
    var username by remember { mutableStateOf(initialUsername.trim()) }
    var question by remember { mutableStateOf<String?>(null) } // null = ainda não procurou
    var answer by remember { mutableStateOf("") }
    var new1 by remember { mutableStateOf("") }
    var new2 by remember { mutableStateOf("") }
    var error by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    val q = question

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Esqueci-me da palavra-passe") },
        text = {
            Column(
                Modifier.verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                if (q == null) {
                    Text("Qual é o teu utilizador?")
                    OutlinedTextField(
                        value = username, onValueChange = { username = it },
                        label = { Text("Utilizador") }, singleLine = true,
                        leadingIcon = { Icon(Icons.Default.Person, null) },
                        modifier = Modifier.fillMaxWidth(),
                    )
                } else if (q.isEmpty()) {
                    Text(
                        "Esta conta foi criada antes de existir a pergunta de segurança, por isso não dá " +
                            "para recuperar a palavra-passe. Se te lembrares dela, entra e define a pergunta " +
                            "em \"A minha conta\"."
                    )
                } else {
                    Text("Responde à tua pergunta:", style = MaterialTheme.typography.labelLarge)
                    Text(q, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
                    PasswordField(answer, { answer = it }, "Resposta")
                    PasswordField(new1, { new1 = it }, "Nova palavra-passe")
                    PasswordField(new2, { new2 = it }, "Repetir nova palavra-passe")
                }
                error?.let { Text(it, color = MaterialTheme.colorScheme.error) }
            }
        },
        confirmButton = {
            when {
                q == null -> TextButton(onClick = {
                    error = null
                    val found = db.securityQuestion(username)
                    if (found == null) error = "Não há nenhuma conta com esse utilizador."
                    else question = found
                }) { Text("Continuar") }
                q.isEmpty() -> TextButton(onClick = onDismiss) { Text("Percebi") }
                else -> TextButton(enabled = !busy, onClick = {
                    error = when {
                        answer.isBlank() -> "Escreve a resposta."
                        new1.length < 6 -> "A nova precisa de pelo menos 6 caracteres."
                        new1 != new2 -> "As novas não coincidem."
                        else -> null
                    }
                    if (error != null) return@TextButton
                    busy = true
                    scope.launch {
                        val u = withContext(Dispatchers.Default) { db.resetPassword(username, answer, new1) }
                        busy = false
                        if (u != null) onReset(u) else error = "A resposta não está certa."
                    }
                }) { Text("Mudar e entrar") }
            }
        },
        dismissButton = {
            if (q == null || q.isNotEmpty()) TextButton(onClick = onDismiss) { Text("Cancelar") }
        },
    )
}

@Composable
fun PasswordField(value: String, onChange: (String) -> Unit, label: String) {
    var visible by remember { mutableStateOf(false) }
    OutlinedTextField(
        value = value, onValueChange = onChange,
        label = { Text(label) }, singleLine = true,
        leadingIcon = { Icon(Icons.Default.Lock, null) },
        trailingIcon = {
            TextButton(onClick = { visible = !visible }) { Text(if (visible) "Ocultar" else "Ver") }
        },
        visualTransformation = if (visible) VisualTransformation.None else PasswordVisualTransformation(),
        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password),
        modifier = Modifier.fillMaxWidth(),
    )
}

@Composable
fun Avatar(name: String, size: Int) {
    val initials = name.trim().split(Regex("\\s+")).filter { it.isNotEmpty() }
        .take(2).joinToString("") { it.first().uppercase() }.ifEmpty { "?" }
    Box(
        Modifier.size(size.dp).clip(CircleShape).background(MaterialTheme.colorScheme.primary),
        contentAlignment = Alignment.Center,
    ) {
        Text(initials, color = Color.White, fontWeight = FontWeight.Bold, fontSize = (size * 0.4).sp)
    }
}

// ---------------- Página inicial ----------------

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun HomeScreen(
    user: User,
    entries: List<Entry>,
    onNew: () -> Unit,
    onOpen: (Entry) -> Unit,
    onToggleFav: (Entry) -> Unit,
    onProfile: () -> Unit,
) {
    var filter by remember { mutableStateOf<String?>(null) } // null = todas, "★" = favoritas
    var query by remember { mutableStateOf("") }
    val shown = entries.filter { e ->
        (filter == null || (filter == "★" && e.favorite) || e.kind == filter) &&
            (query.isBlank() || e.title.contains(query, true) || e.body.contains(query, true))
    }
    val firstName = user.name.trim().substringBefore(' ')

    Scaffold(
        topBar = {
            TopAppBar(
                title = {
                    Column {
                        Text("Olá, $firstName", fontWeight = FontWeight.Bold)
                        Text(
                            user.bio.ifBlank { "Eu sou…" },
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            maxLines = 1, overflow = TextOverflow.Ellipsis,
                        )
                    }
                },
                actions = {
                    IconButton(onClick = onProfile) { Avatar(user.name, 36) }
                },
            )
        },
        floatingActionButton = {
            ExtendedFloatingActionButton(
                onClick = onNew,
                icon = { Icon(Icons.Default.Edit, null) },
                text = { Text("Escrever") },
            )
        },
    ) { pad ->
        Column(Modifier.padding(pad).fillMaxSize()) {
            OutlinedTextField(
                value = query, onValueChange = { query = it },
                placeholder = { Text("Procurar no que escrevi…") },
                leadingIcon = { Icon(Icons.Default.Search, null) },
                trailingIcon = {
                    if (query.isNotEmpty()) IconButton(onClick = { query = "" }) {
                        Icon(Icons.Default.Clear, "Limpar")
                    }
                },
                singleLine = true,
                shape = RoundedCornerShape(28.dp),
                modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp),
            )
            LazyRow(
                contentPadding = PaddingValues(horizontal = 16.dp, vertical = 8.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                item {
                    FilterChip(selected = filter == null, onClick = { filter = null },
                        label = { Text("Tudo (${entries.size})") })
                }
                item {
                    FilterChip(selected = filter == "★", onClick = { filter = "★" },
                        label = { Text("❤️ Favoritas") })
                }
                items(KINDS) { k ->
                    FilterChip(selected = filter == k.key, onClick = { filter = k.key },
                        label = { Text("${k.emoji} ${k.key}") })
                }
            }

            if (shown.isEmpty()) {
                EmptyState(hasAny = entries.isNotEmpty(), onNew = onNew)
            } else {
                LazyColumn(
                    contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 4.dp, bottom = 96.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    items(shown, key = { it.id }) { e ->
                        EntryCard(e, onClick = { onOpen(e) }, onToggleFav = { onToggleFav(e) })
                    }
                }
            }
        }
    }
}

@Composable
fun EmptyState(hasAny: Boolean, onNew: () -> Unit) {
    Column(
        Modifier.fillMaxSize().padding(32.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
    ) {
        Text(if (hasAny) "🔍" else "🌱", fontSize = 48.sp)
        Spacer(Modifier.height(8.dp))
        Text(
            if (hasAny) "Nada encontrado." else "Ainda não escreveste nada.",
            style = MaterialTheme.typography.titleMedium,
        )
        if (!hasAny) {
            Text(
                "Começa por completar a frase: “Eu sou…”",
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                textAlign = TextAlign.Center,
            )
            Spacer(Modifier.height(16.dp))
            FilledTonalButton(onClick = onNew) { Text("Escrever a primeira") }
        }
    }
}

@Composable
fun EntryCard(e: Entry, onClick: () -> Unit, onToggleFav: () -> Unit) {
    val k = kindOf(e.kind)
    ElevatedCard(Modifier.fillMaxWidth().clickable(onClick = onClick)) {
        Column(Modifier.padding(16.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                AssistChip(onClick = onClick, label = { Text("${k.emoji} ${k.key}") })
                if (e.mood.isNotEmpty()) Text("  ${e.mood}", fontSize = 20.sp)
                Spacer(Modifier.weight(1f))
                IconButton(onClick = onToggleFav) {
                    if (e.favorite) Icon(Icons.Default.Favorite, "Favorita", tint = Rosa)
                    else Icon(Icons.Outlined.FavoriteBorder, "Marcar como favorita")
                }
            }
            if (e.title.isNotBlank()) {
                Text(e.title, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
            }
            if (e.body.isNotBlank()) {
                Text(
                    e.body, maxLines = 4, overflow = TextOverflow.Ellipsis,
                    style = MaterialTheme.typography.bodyMedium,
                )
            }
            Spacer(Modifier.height(6.dp))
            Text(
                fmtDate(e.createdAt),
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
    }
}

// ---------------- Escrever / editar ----------------

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun EditorScreen(
    entry: Entry?,
    onBack: () -> Unit,
    onSave: (kind: String, title: String, body: String, mood: String, fav: Boolean) -> Unit,
    onDelete: () -> Unit,
) {
    var kind by remember { mutableStateOf(entry?.kind ?: KINDS.first().key) }
    var title by remember { mutableStateOf(entry?.title ?: "") }
    var body by remember { mutableStateOf(entry?.body ?: "") }
    var mood by remember { mutableStateOf(entry?.mood ?: "") }
    var fav by remember { mutableStateOf(entry?.favorite ?: false) }
    var confirmDelete by remember { mutableStateOf(false) }
    val canSave = title.isNotBlank() || body.isNotBlank()

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text(if (entry == null) "Nova entrada" else "Editar") },
                navigationIcon = {
                    IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Filled.ArrowBack, "Voltar") }
                },
                actions = {
                    IconButton(onClick = { fav = !fav }) {
                        if (fav) Icon(Icons.Default.Favorite, "Favorita", tint = Rosa)
                        else Icon(Icons.Outlined.FavoriteBorder, "Favorita")
                    }
                    if (entry != null) IconButton(onClick = { confirmDelete = true }) {
                        Icon(Icons.Default.Delete, "Apagar")
                    }
                },
            )
        },
        bottomBar = {
            Button(
                onClick = { onSave(kind, title, body, mood, fav) },
                enabled = canSave,
                modifier = Modifier.fillMaxWidth().navigationBarsPadding().imePadding()
                    .padding(16.dp).height(52.dp),
            ) {
                Icon(Icons.Default.Check, null); Spacer(Modifier.width(8.dp)); Text("Guardar")
            }
        },
    ) { pad ->
        Column(
            Modifier.padding(pad).fillMaxSize().verticalScroll(rememberScrollState())
                .padding(horizontal = 16.dp),
        ) {
            entry?.let {
                Text(
                    "Escrito a ${fmtDate(it.createdAt)}",
                    style = MaterialTheme.typography.labelMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                Spacer(Modifier.height(8.dp))
            }
            Text("Sobre o quê?", style = MaterialTheme.typography.labelLarge)
            LazyRow(
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                contentPadding = PaddingValues(vertical = 6.dp),
            ) {
                items(KINDS) { k ->
                    FilterChip(selected = kind == k.key, onClick = { kind = k.key },
                        label = { Text("${k.emoji} ${k.key}") })
                }
            }
            Text("Como te sentes?", style = MaterialTheme.typography.labelLarge)
            LazyRow(
                horizontalArrangement = Arrangement.spacedBy(4.dp),
                contentPadding = PaddingValues(vertical = 6.dp),
            ) {
                items(MOODS) { m ->
                    val sel = mood == m
                    Box(
                        Modifier.size(44.dp).clip(CircleShape)
                            .background(if (sel) MaterialTheme.colorScheme.primaryContainer else Color.Transparent)
                            .clickable { mood = if (sel) "" else m },
                        contentAlignment = Alignment.Center,
                    ) { Text(m, fontSize = 24.sp) }
                }
            }
            Spacer(Modifier.height(8.dp))
            OutlinedTextField(
                value = title, onValueChange = { title = it },
                label = { Text("Título (opcional)") }, singleLine = true,
                modifier = Modifier.fillMaxWidth(),
            )
            Spacer(Modifier.height(12.dp))
            OutlinedTextField(
                value = body, onValueChange = { body = it },
                placeholder = { Text(kindOf(kind).prompt, fontStyle = FontStyle.Italic) },
                minLines = 10,
                modifier = Modifier.fillMaxWidth(),
            )
            Spacer(Modifier.height(16.dp))
        }
    }

    if (confirmDelete) {
        AlertDialog(
            onDismissRequest = { confirmDelete = false },
            title = { Text("Apagar esta entrada?") },
            text = { Text("Não dá para desfazer.") },
            confirmButton = {
                TextButton(onClick = { confirmDelete = false; onDelete() }) {
                    Text("Apagar", color = MaterialTheme.colorScheme.error)
                }
            },
            dismissButton = { TextButton(onClick = { confirmDelete = false }) { Text("Cancelar") } },
        )
    }
}

// ---------------- Perfil / conta ----------------

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ProfileScreen(
    db: Db,
    user: User,
    entries: List<Entry>,
    onBack: () -> Unit,
    onUserChanged: () -> Unit,
    onLogout: () -> Unit,
) {
    var name by remember(user) { mutableStateOf(user.name) }
    var bio by remember(user) { mutableStateOf(user.bio) }
    var dialog by remember { mutableStateOf<String?>(null) } // "pass" | "question" | "delete"
    var hasQuestion by remember(user) { mutableStateOf(db.securityQuestionOf(user.id).isNotEmpty()) }
    var msg by remember { mutableStateOf<String?>(null) }
    val dirty = name.trim() != user.name || bio.trim() != user.bio

    val days = TimeUnit.MILLISECONDS.toDays(System.currentTimeMillis() - user.createdAt) + 1
    val distinctDays = entries.map { TimeUnit.MILLISECONDS.toDays(it.createdAt) }.distinct().size
    val words = entries.sumOf { (it.title + " " + it.body).split(Regex("\\s+")).count(String::isNotBlank) }

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text("A minha conta") },
                navigationIcon = {
                    IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Filled.ArrowBack, "Voltar") }
                },
            )
        },
    ) { pad ->
        Column(
            Modifier.padding(pad).fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Avatar(user.name, 88)
            Spacer(Modifier.height(8.dp))
            Text(user.name, style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold)
            Text("@${user.username}", color = MaterialTheme.colorScheme.onSurfaceVariant)
            Text(
                "Conta criada a ${fmtDate(user.createdAt).substringBefore(',')}",
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            Spacer(Modifier.height(16.dp))

            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Stat("Entradas", entries.size.toString(), Modifier.weight(1f))
                Stat("Palavras", words.toString(), Modifier.weight(1f))
                Stat("Dias a escrever", "$distinctDays/$days", Modifier.weight(1f))
            }
            Spacer(Modifier.height(8.dp))
            Card(Modifier.fillMaxWidth()) {
                Column(Modifier.padding(16.dp)) {
                    Text("O que mais escreves", style = MaterialTheme.typography.titleSmall)
                    Spacer(Modifier.height(8.dp))
                    val max = KINDS.maxOf { k -> entries.count { it.kind == k.key } }.coerceAtLeast(1)
                    KINDS.forEach { k ->
                        val n = entries.count { it.kind == k.key }
                        Row(verticalAlignment = Alignment.CenterVertically,
                            modifier = Modifier.padding(vertical = 3.dp)) {
                            Text("${k.emoji} ${k.key}", Modifier.width(130.dp),
                                style = MaterialTheme.typography.bodySmall)
                            LinearProgressIndicator(
                                progress = { n.toFloat() / max },
                                modifier = Modifier.weight(1f).height(8.dp).clip(RoundedCornerShape(4.dp)),
                            )
                            Text(" $n", Modifier.width(32.dp), style = MaterialTheme.typography.bodySmall)
                        }
                    }
                }
            }

            Spacer(Modifier.height(20.dp))
            Text("Perfil", style = MaterialTheme.typography.titleMedium, modifier = Modifier.fillMaxWidth())
            Spacer(Modifier.height(8.dp))
            OutlinedTextField(
                value = name, onValueChange = { name = it }, label = { Text("Nome") },
                singleLine = true, modifier = Modifier.fillMaxWidth(),
            )
            Spacer(Modifier.height(12.dp))
            OutlinedTextField(
                value = bio, onValueChange = { bio = it },
                label = { Text("Eu sou…") },
                placeholder = { Text("Descreve-te numa frase") },
                minLines = 2, modifier = Modifier.fillMaxWidth(),
            )
            Spacer(Modifier.height(12.dp))
            Button(
                onClick = {
                    db.updateProfile(user.id, name.ifBlank { user.name }, bio)
                    onUserChanged(); msg = "Perfil guardado."
                },
                enabled = dirty, modifier = Modifier.fillMaxWidth(),
            ) { Text("Guardar perfil") }
            msg?.let { Text(it, color = MaterialTheme.colorScheme.primary, modifier = Modifier.padding(top = 8.dp)) }

            Spacer(Modifier.height(20.dp))
            Text("Segurança", style = MaterialTheme.typography.titleMedium, modifier = Modifier.fillMaxWidth())
            Spacer(Modifier.height(8.dp))
            if (!hasQuestion) {
                Card(
                    Modifier.fillMaxWidth().padding(bottom = 8.dp),
                    colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.secondaryContainer),
                ) {
                    Text(
                        "⚠️ Ainda não tens pergunta de segurança. Sem ela, se te esqueceres da palavra-passe não a consegues recuperar.",
                        Modifier.padding(12.dp), style = MaterialTheme.typography.bodySmall,
                    )
                }
            }
            OutlinedButton(onClick = { dialog = "question" }, modifier = Modifier.fillMaxWidth()) {
                Icon(Icons.Default.Info, null); Spacer(Modifier.width(8.dp))
                Text(if (hasQuestion) "Mudar pergunta de segurança" else "Definir pergunta de segurança")
            }
            Spacer(Modifier.height(8.dp))
            OutlinedButton(onClick = { dialog = "pass" }, modifier = Modifier.fillMaxWidth()) {
                Icon(Icons.Default.Lock, null); Spacer(Modifier.width(8.dp)); Text("Mudar palavra-passe")
            }
            Spacer(Modifier.height(8.dp))
            OutlinedButton(onClick = onLogout, modifier = Modifier.fillMaxWidth()) {
                Icon(Icons.AutoMirrored.Filled.ExitToApp, null); Spacer(Modifier.width(8.dp)); Text("Terminar sessão")
            }
            Spacer(Modifier.height(8.dp))
            TextButton(onClick = { dialog = "delete" }, modifier = Modifier.fillMaxWidth()) {
                Text("Apagar conta e tudo o que escrevi", color = MaterialTheme.colorScheme.error)
            }
            Spacer(Modifier.height(24.dp))
        }
    }

    when (dialog) {
        "pass" -> ChangePasswordDialog(
            db, user.id,
            onDone = { dialog = null; msg = "Palavra-passe alterada." },
            onDismiss = { dialog = null },
        )
        "question" -> SecurityQuestionDialog(
            db, user.id,
            onDone = { dialog = null; hasQuestion = true; msg = "Pergunta de segurança guardada." },
            onDismiss = { dialog = null },
        )
        "delete" -> DeleteAccountDialog(
            db, user.id,
            onDeleted = { dialog = null; onLogout() },
            onDismiss = { dialog = null },
        )
    }
}

@Composable
fun Stat(label: String, value: String, modifier: Modifier) {
    Card(modifier, colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.primaryContainer)) {
        Column(Modifier.fillMaxWidth().padding(12.dp), horizontalAlignment = Alignment.CenterHorizontally) {
            Text(value, style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
            Text(label, style = MaterialTheme.typography.labelSmall, textAlign = TextAlign.Center)
        }
    }
}

@Composable
fun ChangePasswordDialog(db: Db, userId: Long, onDone: () -> Unit, onDismiss: () -> Unit) {
    var old by remember { mutableStateOf("") }
    var new1 by remember { mutableStateOf("") }
    var new2 by remember { mutableStateOf("") }
    var error by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Mudar palavra-passe") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                PasswordField(old, { old = it }, "Atual")
                PasswordField(new1, { new1 = it }, "Nova")
                PasswordField(new2, { new2 = it }, "Repetir nova")
                error?.let { Text(it, color = MaterialTheme.colorScheme.error) }
            }
        },
        confirmButton = {
            TextButton(enabled = !busy, onClick = {
                error = when {
                    new1.length < 6 -> "A nova precisa de pelo menos 6 caracteres."
                    new1 != new2 -> "As novas não coincidem."
                    else -> null
                }
                if (error != null) return@TextButton
                busy = true
                scope.launch {
                    val ok = withContext(Dispatchers.Default) {
                        db.checkPassword(userId, old).also { if (it) db.changePassword(userId, new1) }
                    }
                    busy = false
                    if (ok) onDone() else error = "A palavra-passe atual está errada."
                }
            }) { Text("Alterar") }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Cancelar") } },
    )
}

@Composable
fun SecurityQuestionDialog(db: Db, userId: Long, onDone: () -> Unit, onDismiss: () -> Unit) {
    var question by remember { mutableStateOf(db.securityQuestionOf(userId)) }
    var answer by remember { mutableStateOf("") }
    var pass by remember { mutableStateOf("") }
    var error by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Pergunta de segurança") },
        text = {
            Column(
                Modifier.verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                SecurityQuestionFields(question, { question = it }, answer, { answer = it })
                PasswordField(pass, { pass = it }, "Palavra-passe atual")
                error?.let { Text(it, color = MaterialTheme.colorScheme.error) }
            }
        },
        confirmButton = {
            TextButton(enabled = !busy, onClick = {
                error = when {
                    question.isBlank() -> "Escreve uma pergunta."
                    answer.isBlank() -> "Escreve a resposta."
                    else -> null
                }
                if (error != null) return@TextButton
                busy = true
                scope.launch {
                    val ok = withContext(Dispatchers.Default) {
                        db.checkPassword(userId, pass).also { if (it) db.setSecurityQuestion(userId, question, answer) }
                    }
                    busy = false
                    if (ok) onDone() else error = "A palavra-passe atual está errada."
                }
            }) { Text("Guardar") }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Cancelar") } },
    )
}

@Composable
fun DeleteAccountDialog(
    db: Db, userId: Long, accountName: String? = null,
    onDeleted: () -> Unit, onDismiss: () -> Unit,
) {
    var pass by remember { mutableStateOf("") }
    var error by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(if (accountName != null) "Eliminar a conta de $accountName?" else "Apagar conta?") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("A conta e todas as entradas vão ser apagadas para sempre. Confirma com a tua palavra-passe.")
                PasswordField(pass, { pass = it }, "Palavra-passe")
                error?.let { Text(it, color = MaterialTheme.colorScheme.error) }
            }
        },
        confirmButton = {
            TextButton(enabled = !busy, onClick = {
                busy = true
                scope.launch {
                    val ok = withContext(Dispatchers.Default) {
                        db.checkPassword(userId, pass).also { if (it) db.deleteUser(userId) }
                    }
                    busy = false
                    if (ok) onDeleted() else error = "Palavra-passe errada."
                }
            }) { Text("Apagar tudo", color = MaterialTheme.colorScheme.error) }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Cancelar") } },
    )
}
