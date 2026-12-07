package com.example.mydiary

import android.content.Context
import androidx.room.Dao
import androidx.room.Database
import androidx.room.Entity
import androidx.room.PrimaryKey
import androidx.room.Query
import androidx.room.Room
import androidx.room.RoomDatabase
import androidx.room.Upsert
import kotlinx.coroutines.flow.Flow

@Entity(tableName = "entries")
data class DiaryEntry(
    @PrimaryKey val id: String,
    val epochDay: Long,
    val createdAt: Long,
    val title: String,
    val bodyMarkdown: String,
    val mood: Int? = null,
    val isFavorite: Boolean = false,
    val isDeleted: Boolean = false
)

@Dao
interface EntryDao {
    @Query("SELECT * FROM entries WHERE isDeleted = 0 ORDER BY epochDay DESC, createdAt DESC")
    fun observeEntries(): Flow<List<DiaryEntry>>

    @Query("SELECT * FROM entries WHERE isDeleted = 0 AND epochDay = :day ORDER BY createdAt DESC")
    fun observeDay(day: Long): Flow<List<DiaryEntry>>

    @Query("SELECT * FROM entries WHERE isDeleted = 0 AND (title LIKE '%' || :query || '%' OR bodyMarkdown LIKE '%' || :query || '%') ORDER BY epochDay DESC")
    fun search(query: String): Flow<List<DiaryEntry>>

    @Query("SELECT * FROM entries WHERE isDeleted = 1 ORDER BY epochDay DESC")
    fun observeTrash(): Flow<List<DiaryEntry>>

    @Upsert
    suspend fun save(entry: DiaryEntry)

    @Query("UPDATE entries SET isDeleted = 1 WHERE id = :id")
    suspend fun moveToTrash(id: String)

    @Query("UPDATE entries SET isDeleted = 0 WHERE id = :id")
    suspend fun restore(id: String)

    @Query("DELETE FROM entries WHERE id = :id")
    suspend fun deletePermanently(id: String)
}

@Database(entities = [DiaryEntry::class], version = 1, exportSchema = true)
abstract class DiaryDatabase : RoomDatabase() {
    abstract fun entries(): EntryDao

    companion object {
        @Volatile private var instance: DiaryDatabase? = null

        fun get(context: Context): DiaryDatabase = instance ?: synchronized(this) {
            instance ?: Room.databaseBuilder(
                context.applicationContext,
                DiaryDatabase::class.java,
                "my-diary.db"
            ).build().also { instance = it }
        }
    }
}
