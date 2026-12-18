package com.libra.cctv.data

import androidx.room.*
import kotlinx.coroutines.flow.Flow

@Dao
interface EventDao {
    @Query("SELECT * FROM events ORDER BY createdAt DESC")
    fun observeAll(): Flow<List<EventEntity>>

    @Query("SELECT * FROM events ORDER BY createdAt DESC LIMIT :limit")
    fun observeRecent(limit: Int): Flow<List<EventEntity>>

    @Query("SELECT * FROM events WHERE synced = 0 ORDER BY createdAt ASC LIMIT :limit")
    suspend fun getUnsynced(limit: Int = 20): List<EventEntity>

    @Query("SELECT * FROM events WHERE id = :id")
    suspend fun getById(id: String): EventEntity?

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insert(event: EventEntity)

    @Update
    suspend fun update(event: EventEntity)

    @Query("UPDATE events SET synced = 1, snapshotUrl = :snapshotUrl, clipUrl = :clipUrl WHERE id = :id")
    suspend fun markSynced(id: String, snapshotUrl: String?, clipUrl: String?)

    @Query("DELETE FROM events WHERE id = :id")
    suspend fun deleteById(id: String)

    @Query("DELETE FROM events WHERE createdAt < :before")
    suspend fun deleteOlderThan(before: Long)

    @Query("SELECT COUNT(*) FROM events")
    suspend fun count(): Int

    @Query("SELECT COUNT(*) FROM events WHERE createdAt > :since")
    suspend fun countSince(since: Long): Int
}

@Dao
interface CameraConfigDao {
    @Query("SELECT * FROM camera_config WHERE id = 'local'")
    fun observe(): Flow<CameraConfigEntity?>

    @Query("SELECT * FROM camera_config WHERE id = 'local'")
    suspend fun get(): CameraConfigEntity?

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsert(config: CameraConfigEntity)
}
