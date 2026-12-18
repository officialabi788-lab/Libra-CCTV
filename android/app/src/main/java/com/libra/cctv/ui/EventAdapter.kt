package com.libra.cctv.ui

import android.view.LayoutInflater
import android.view.ViewGroup
import androidx.recyclerview.widget.RecyclerView
import com.libra.cctv.R
import com.libra.cctv.data.EventEntity
import java.text.SimpleDateFormat
import java.util.*

class EventAdapter(private val onClick: (EventEntity) -> Unit) : RecyclerView.Adapter<EventAdapter.VH>() {
    private var items: List<EventEntity> = emptyList()
    private val fmt = SimpleDateFormat("dd MMM · HH:mm:ss", Locale.getDefault())

    fun submit(list: List<EventEntity>) { items = list; notifyDataSetChanged() }

    class VH(val view: android.view.View) : RecyclerView.ViewHolder(view) {
        val type: android.widget.TextView = view.findViewById(R.id.tvType)
        val time: android.widget.TextView = view.findViewById(R.id.tvTime)
        val detail: android.widget.TextView = view.findViewById(R.id.tvDetail)
        val badge: android.widget.TextView = view.findViewById(R.id.tvBadge)
    }

    override fun onCreateViewHolder(parent: ViewGroup, viewType: Int): VH {
        val v = LayoutInflater.from(parent.context).inflate(R.layout.item_event, parent, false)
        return VH(v)
    }

    override fun onBindViewHolder(holder: VH, position: Int) {
        val e = items[position]
        holder.type.text = e.eventType.replace('_', ' ').uppercase()
        holder.time.text = fmt.format(Date(e.createdAt))
        holder.detail.text = "${e.cameraName} · ${e.objectCount} obj · ${if (e.confidence != null) "${(e.confidence!! * 100).toInt()}%" else "rule-based"}"
        holder.badge.text = e.eventType.uppercase()
        val color = when (e.eventType) {
            "intrusion" -> "#FF5F6D"
            "person" -> "#2DD4FF"
            "vehicle" -> "#F5C451"
            "motion" -> "#3DDC97"
            else -> "#9FB3CC"
        }
        holder.badge.setTextColor(android.graphics.Color.parseColor(color))
        holder.view.setOnClickListener { onClick(e) }
    }

    override fun getItemCount() = items.size
}
