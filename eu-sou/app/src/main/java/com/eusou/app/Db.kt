package com.eusou.app

import android.content.ContentValues
import android.content.Context
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper
import java.security.MessageDigest
import java.security.SecureRandom
import javax.crypto.SecretKeyFactory
import javax.crypto.spec.PBEKeySpec

data class User(
    val id: Long,
    val name: String,
    val username: String,
    val bio: String,
    val createdAt: Long,
)

data class Entry(
    val id: Long,
    val userId: Long,
    val kind: String,
    val title: String,
    val body: String,
    val mood: String,
    val favorite: Boolean,
    val createdAt: Long,
    val updatedAt: Long,
)

/** Base de dados local (SQLite). Cada conta só vê as suas próprias entradas. */
class Db(context: Context) : SQLiteOpenHelper(context, "eusou.db", null, 2) {

    override fun onCreate(db: SQLiteDatabase) {
        db.execSQL(
            """CREATE TABLE users(
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                username TEXT NOT NULL UNIQUE COLLATE NOCASE,
                pass_hash TEXT NOT NULL,
                salt TEXT NOT NULL,
                bio TEXT NOT NULL DEFAULT '',
                created_at INTEGER NOT NULL,
                sec_question TEXT NOT NULL DEFAULT '',
                sec_hash TEXT NOT NULL DEFAULT '',
                sec_salt TEXT NOT NULL DEFAULT '')"""
        )
        db.execSQL(
            """CREATE TABLE entries(
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                kind TEXT NOT NULL,
                title TEXT NOT NULL,
                body TEXT NOT NULL,
                mood TEXT NOT NULL DEFAULT '',
                favorite INTEGER NOT NULL DEFAULT 0,
                created_at INTEGER NOT NULL,
                updated_at INTEGER NOT NULL)"""
        )
        db.execSQL("CREATE INDEX idx_entries_user ON entries(user_id, created_at)")
    }

    override fun onUpgrade(db: SQLiteDatabase, oldVersion: Int, newVersion: Int) {
        if (oldVersion < 2) {
            db.execSQL("ALTER TABLE users ADD COLUMN sec_question TEXT NOT NULL DEFAULT ''")
            db.execSQL("ALTER TABLE users ADD COLUMN sec_hash TEXT NOT NULL DEFAULT ''")
            db.execSQL("ALTER TABLE users ADD COLUMN sec_salt TEXT NOT NULL DEFAULT ''")
        }
    }

    override fun onConfigure(db: SQLiteDatabase) {
        db.setForeignKeyConstraintsEnabled(true)
    }

    // ---------- Contas ----------

    fun usernameExists(username: String): Boolean =
        readableDatabase.rawQuery(
            "SELECT 1 FROM users WHERE username = ?", arrayOf(username.trim())
        ).use { it.moveToFirst() }

    fun createUser(
        name: String, username: String, password: String,
        question: String, answer: String,
    ): Long {
        val salt = Crypto.newSalt()
        val secSalt = Crypto.newSalt()
        val cv = ContentValues().apply {
            put("sec_question", question.trim())
            put("sec_salt", secSalt)
            put("sec_hash", Crypto.hash(normalizeAnswer(answer), secSalt))
            put("name", name.trim())
            put("username", username.trim())
            put("salt", salt)
            put("pass_hash", Crypto.hash(password, salt))
            put("created_at", System.currentTimeMillis())
        }
        return writableDatabase.insertOrThrow("users", null, cv)
    }

    /** Devolve o utilizador se a palavra-passe estiver certa, ou null. */
    fun login(username: String, password: String): User? {
        val row = readableDatabase.rawQuery(
            "SELECT id, pass_hash, salt FROM users WHERE username = ?",
            arrayOf(username.trim())
        ).use { c ->
            if (!c.moveToFirst()) null else Triple(c.getLong(0), c.getString(1), c.getString(2))
        } ?: return null
        val (id, hash, salt) = row
        return if (Crypto.matches(password, salt, hash)) user(id) else null
    }

    fun checkPassword(userId: Long, password: String): Boolean =
        readableDatabase.rawQuery(
            "SELECT pass_hash, salt FROM users WHERE id = ?", arrayOf(userId.toString())
        ).use { c ->
            c.moveToFirst() && Crypto.matches(password, c.getString(1), c.getString(0))
        }

    // ---------- Pergunta de segurança (recuperar palavra-passe) ----------

    /** Respostas comparadas sem diferenças de maiúsculas, acentos ou espaços extra. */
    private fun normalizeAnswer(answer: String): String =
        java.text.Normalizer.normalize(answer.trim().lowercase(), java.text.Normalizer.Form.NFD)
            .replace(Regex("\\p{M}+"), "")
            .replace(Regex("\\s+"), " ")

    /** A pergunta que a pessoa escolheu, ou "" se a conta não tem nenhuma. null se o utilizador não existe. */
    fun securityQuestion(username: String): String? =
        readableDatabase.rawQuery(
            "SELECT sec_question, sec_hash FROM users WHERE username = ?", arrayOf(username.trim())
        ).use { c ->
            if (!c.moveToFirst()) null
            else if (c.getString(1).isEmpty()) "" else c.getString(0)
        }

    fun securityQuestionOf(userId: Long): String =
        readableDatabase.rawQuery(
            "SELECT sec_question FROM users WHERE id = ?", arrayOf(userId.toString())
        ).use { c -> if (c.moveToFirst()) c.getString(0) else "" }

    fun setSecurityQuestion(userId: Long, question: String, answer: String) {
        val salt = Crypto.newSalt()
        val cv = ContentValues().apply {
            put("sec_question", question.trim())
            put("sec_salt", salt)
            put("sec_hash", Crypto.hash(normalizeAnswer(answer), salt))
        }
        writableDatabase.update("users", cv, "id = ?", arrayOf(userId.toString()))
    }

    /** Se a resposta estiver certa, troca a palavra-passe e devolve o utilizador. */
    fun resetPassword(username: String, answer: String, newPassword: String): User? {
        val row = readableDatabase.rawQuery(
            "SELECT id, sec_hash, sec_salt FROM users WHERE username = ?", arrayOf(username.trim())
        ).use { c ->
            if (!c.moveToFirst()) null else Triple(c.getLong(0), c.getString(1), c.getString(2))
        } ?: return null
        val (id, hash, salt) = row
        if (hash.isEmpty() || !Crypto.matches(normalizeAnswer(answer), salt, hash)) return null
        changePassword(id, newPassword)
        return user(id)
    }

    fun changePassword(userId: Long, newPassword: String) {
        val salt = Crypto.newSalt()
        val cv = ContentValues().apply {
            put("salt", salt)
            put("pass_hash", Crypto.hash(newPassword, salt))
        }
        writableDatabase.update("users", cv, "id = ?", arrayOf(userId.toString()))
    }

    fun user(id: Long): User? =
        readableDatabase.rawQuery(
            "SELECT id, name, username, bio, created_at FROM users WHERE id = ?",
            arrayOf(id.toString())
        ).use { c ->
            if (!c.moveToFirst()) null
            else User(c.getLong(0), c.getString(1), c.getString(2), c.getString(3), c.getLong(4))
        }

    fun allUsers(): List<User> =
        readableDatabase.rawQuery(
            "SELECT id, name, username, bio, created_at FROM users ORDER BY name COLLATE NOCASE",
            null
        ).use { c ->
            buildList {
                while (c.moveToNext()) add(
                    User(c.getLong(0), c.getString(1), c.getString(2), c.getString(3), c.getLong(4))
                )
            }
        }

    fun updateProfile(userId: Long, name: String, bio: String) {
        val cv = ContentValues().apply {
            put("name", name.trim())
            put("bio", bio.trim())
        }
        writableDatabase.update("users", cv, "id = ?", arrayOf(userId.toString()))
    }

    fun deleteUser(userId: Long) {
        writableDatabase.delete("users", "id = ?", arrayOf(userId.toString()))
    }

    // ---------- Entradas ----------

    fun entries(userId: Long): List<Entry> =
        readableDatabase.rawQuery(
            """SELECT id, user_id, kind, title, body, mood, favorite, created_at, updated_at
               FROM entries WHERE user_id = ? ORDER BY created_at DESC""",
            arrayOf(userId.toString())
        ).use { c ->
            buildList {
                while (c.moveToNext()) add(
                    Entry(
                        c.getLong(0), c.getLong(1), c.getString(2), c.getString(3),
                        c.getString(4), c.getString(5), c.getInt(6) == 1,
                        c.getLong(7), c.getLong(8)
                    )
                )
            }
        }

    fun saveEntry(
        userId: Long, id: Long?, kind: String, title: String, body: String,
        mood: String, favorite: Boolean,
    ): Long {
        val now = System.currentTimeMillis()
        val cv = ContentValues().apply {
            put("kind", kind)
            put("title", title.trim())
            put("body", body.trim())
            put("mood", mood)
            put("favorite", if (favorite) 1 else 0)
            put("updated_at", now)
        }
        return if (id == null) {
            cv.put("user_id", userId)
            cv.put("created_at", now)
            writableDatabase.insertOrThrow("entries", null, cv)
        } else {
            writableDatabase.update(
                "entries", cv, "id = ? AND user_id = ?",
                arrayOf(id.toString(), userId.toString())
            )
            id
        }
    }

    fun setFavorite(userId: Long, id: Long, favorite: Boolean) {
        val cv = ContentValues().apply { put("favorite", if (favorite) 1 else 0) }
        writableDatabase.update(
            "entries", cv, "id = ? AND user_id = ?", arrayOf(id.toString(), userId.toString())
        )
    }

    fun deleteEntry(userId: Long, id: Long) {
        writableDatabase.delete(
            "entries", "id = ? AND user_id = ?", arrayOf(id.toString(), userId.toString())
        )
    }
}

/** Palavras-passe guardadas com PBKDF2 + sal aleatório (nunca em texto simples). */
object Crypto {
    private const val ITERATIONS = 120_000

    fun newSalt(): String {
        val bytes = ByteArray(16).also { SecureRandom().nextBytes(it) }
        return bytes.toHex()
    }

    fun hash(password: String, salt: String): String {
        val spec = PBEKeySpec(password.toCharArray(), salt.hexToBytes(), ITERATIONS, 256)
        val key = SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256").generateSecret(spec)
        spec.clearPassword()
        return key.encoded.toHex()
    }

    fun matches(password: String, salt: String, expected: String): Boolean =
        MessageDigest.isEqual(hash(password, salt).toByteArray(), expected.toByteArray())

    private fun ByteArray.toHex() = joinToString("") { "%02x".format(it) }
    private fun String.hexToBytes() = chunked(2).map { it.toInt(16).toByte() }.toByteArray()
}

/** Guarda qual a conta com sessão iniciada. */
class Session(context: Context) {
    private val prefs = context.getSharedPreferences("session", Context.MODE_PRIVATE)
    var userId: Long?
        get() = prefs.getLong("user_id", -1L).takeIf { it > 0 }
        set(value) {
            prefs.edit().apply {
                if (value == null) remove("user_id") else putLong("user_id", value)
            }.apply()
        }
}
