package com.libra.cctv.ui

import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.widget.Toast
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.FileProvider
import androidx.lifecycle.lifecycleScope
import androidx.recyclerview.widget.LinearLayoutManager
import com.libra.cctv.R
import com.libra.cctv.LibraApp
import com.libra.cctv.data.EventEntity
import com.libra.cctv.databinding.ActivityEventsBinding
import kotlinx.coroutines.flow.collect
import kotlinx.coroutines.launch
import java.io.File
import java.text.SimpleDateFormat
import java.util.*

class EventsActivity : AppCompatActivity() {
    private lateinit var binding: ActivityEventsBinding
    private val adapter = EventAdapter { event -> openDetail(event) }
    private val fmt = SimpleDateFormat("dd MMM HH:mm:ss", Locale.getDefault())

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        binding = ActivityEventsBinding.inflate(layoutInflater)
        setContentView(binding.root)
        supportActionBar?.title = "Detection Events"
        supportActionBar?.setDisplayHomeAsUpEnabled(true)

        binding.recycler.layoutManager = LinearLayoutManager(this)
        binding.recycler.adapter = adapter

        lifecycleScope.launch {
            (application as LibraApp).database.eventDao().observeAll().collect { list ->
                adapter.submit(list)
                binding.tvCount.text = "${list.size} EVENTS"
            }
        }

        binding.btnExport.setOnClickListener { exportCsv() }
        binding.btnBack.setOnClickListener { finish() }
    }

    private fun openDetail(event: EventEntity) {
        Intent(this, EventDetailActivity::class.java).apply {
            putExtra("event_id", event.id)
        }.also { startActivity(it) }
    }

    private fun exportCsv() {
        lifecycleScope.launch {
            val list = (application as LibraApp).database.eventDao().observeAll().let { flow ->
                // collect first emission
                var result: List<EventEntity> = emptyList()
                flow.collect { result = it; throw kotlinx.coroutines.flow.FlowCollectorCancellationException() }
                result
            }
            val sb = StringBuilder("id,time,camera,type,confidence,objects,motion,metadata\n")
            list.forEach { e ->
                sb.append("${e.id},${Date(e.createdAt)},${e.cameraName},${e.event_type_placeholder()},${e.confidence ?: ""},${e.objectCount},${e.motionDetected},\"${e.metadataJson.replace("\"", "\"\"")}\"\n")
            }
            val f = File(filesDir, "export_events_${System.currentTimeMillis()}.csv")
            f.writeText(sb.toString())
            val uri = FileProvider.getUriForFile(this, "${packageName}.fileprovider", f)
            startActivity(Intent(Intent.ACTION_VIEW).setDataAndType(uri, "text/csv").addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION))
        }
    }

    override fun onSupportNavigateUp(): Boolean { finish(); return true }
}

private fun EventEntity.event_type_placeholder(): String = this.eventType
