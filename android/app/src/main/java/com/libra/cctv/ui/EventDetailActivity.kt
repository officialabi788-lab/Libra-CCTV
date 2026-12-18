package com.libra.cctv.ui

import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.widget.Toast
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.FileProvider
import androidx.lifecycle.lifecycleScope
import com.libra.cctv.LibraApp
import com.libra.cctv.databinding.ActivityEventDetailBinding
import kotlinx.coroutines.launch
import java.io.File
import java.text.SimpleDateFormat
import java.util.*

class EventDetailActivity : AppCompatActivity() {
    private lateinit var binding: ActivityEventDetailBinding
    private val fmt = SimpleDateFormat("dd MMM yyyy · HH:mm:ss", Locale.getDefault())

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        binding = ActivityEventDetailBinding.inflate(layoutInflater)
        setContentView(binding.root)
        supportActionBar?.title = "Event Detail"
        supportActionBar?.setDisplayHomeAsUpEnabled(true)

        val id = intent.getStringExtra("event_id") ?: run { finish(); return }
        lifecycleScope.launch {
            val e = (application as LibraApp).database.eventDao().getById(id) ?: run { finish(); return@launch }
            binding.tvType.text = e.eventType.replace('_', ' ').uppercase()
            binding.tvTime.text = fmt.format(Date(e.createdAt))
            binding.tvCamera.text = e.cameraName
            binding.tvConfidence.text = if (e.confidence != null) "${(e.confidence!! * 100).toInt()}%" else "Rule-based"
            binding.tvObjects.text = e.objectCount.toString()
            binding.tvMotion.text = if (e.motionDetected) "DETECTED" else "NONE"
            binding.tvMetadata.text = try {
                android.util.JsonReader(java.io.StringReader(e.metadataJson)).use { reader ->
                    val sb = StringBuilder(); reader.beginObject()
                    while (reader.hasNext()) { val n = reader.nextName(); sb.append("$n: ${reader.nextString()}\n") }
                    reader.endObject(); sb.toString()
                }
            } catch (_: Exception) { e.metadataJson }

            binding.btnSnapshot.setOnClickListener {
                val p = e.snapshotPath
                if (p.isNullOrBlank() || !File(p).exists()) { toast("Snapshot unavailable"); return@setOnClickListener }
                val uri = FileProvider.getUriForFile(this@EventDetailActivity, "${packageName}.fileprovider", File(p))
                startActivity(Intent(Intent.ACTION_VIEW).setDataAndType(uri, "image/jpeg").addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION))
            }
            binding.btnClip.setOnClickListener {
                val p = e.clipPath
                if (p.isNullOrBlank() || !File(p).exists()) { toast("Clip unavailable"); return@setOnClickListener }
                val uri = FileProvider.getUriForFile(this@EventDetailActivity, "${packageName}.fileprovider", File(p))
                startActivity(Intent(Intent.ACTION_VIEW).setDataAndType(uri, "video/mp4").addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION))
            }
            binding.btnDelete.setOnClickListener {
                lifecycleScope.launch {
                    (application as LibraApp).database.eventDao().deleteById(e.id)
                    listOf(e.snapshotPath, e.clipPath).forEach { it?.let { p -> File(p).delete() } }
                    toast("Event deleted"); finish()
                }
            }
        }
    }

    private fun toast(m: String) = Toast.makeText(this, m, Toast.LENGTH_SHORT).show()
    override fun onSupportNavigateUp(): Boolean { finish(); return true }
}
