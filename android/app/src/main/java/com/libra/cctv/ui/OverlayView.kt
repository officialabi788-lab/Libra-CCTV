package com.libra.cctv.ui

import android.content.Context
import android.graphics.*
import android.util.AttributeSet
import android.view.View
import com.libra.cctv.ai.DetectedBox

class OverlayView @JvmOverloads constructor(
    context: Context, attrs: AttributeSet? = null
) : View(context, attrs) {

    private var boxes: List<DetectedBox> = emptyList()
    private var intrusionRect: RectF? = null
    private var showIntrusionZone: Boolean = false

    private val boxPaintPerson = Paint().apply {
        style = Paint.Style.STROKE; strokeWidth = 3f; color = Color.parseColor("#2DD4FF"); isAntiAlias = true
    }
    private val boxPaintVehicle = Paint().apply {
        style = Paint.Style.STROKE; strokeWidth = 3f; color = Color.parseColor("#F5C451"); isAntiAlias = true
    }
    private val boxPaintObject = Paint().apply {
        style = Paint.Style.STROKE; strokeWidth = 3f; color = Color.parseColor("#3DDC97"); isAntiAlias = true
    }
    private val boxPaintIntrusion = Paint().apply {
        style = Paint.Style.STROKE; strokeWidth = 3f; color = Color.parseColor("#FF5F6D"); isAntiAlias = true
        pathEffect = DashPathEffect(floatArrayOf(12f, 8f), 0f)
    }
    private val zonePaint = Paint().apply {
        style = Paint.Style.STROKE; strokeWidth = 2f; color = Color.parseColor("#66FF5F6D"); isAntiAlias = true
        pathEffect = DashPathEffect(floatArrayOf(10f, 10f), 0f)
    }
    private val zoneFill = Paint().apply {
        style = Paint.Style.FILL; color = Color.parseColor("#11FF5F6D")
    }
    private val labelPaint = Paint().apply {
        color = Color.parseColor("#041018"); textSize = 28f; isAntiAlias = true; typeface = Typeface.create(Typeface.MONOSPACE, Typeface.BOLD)
    }
    private val labelBgPerson = Paint().apply { style = Paint.Style.FILL; color = Color.parseColor("#E62DD4FF") }
    private val labelBgVehicle = Paint().apply { style = Paint.Style.FILL; color = Color.parseColor("#E6F5C451") }
    private val labelBgObject = Paint().apply { style = Paint.Style.FILL; color = Color.parseColor("#E63DDC97") }
    private val labelBgIntrusion = Paint().apply { style = Paint.Style.FILL; color = Color.parseColor("#E6FF5F6D") }

    fun setDetections(newBoxes: List<DetectedBox>) {
        boxes = newBoxes
        postInvalidateOnAnimation()
    }

    fun setIntrusionZone(x: Float, y: Float, w: Float, h: Float, enabled: Boolean) {
        showIntrusionZone = enabled
        intrusionRect = RectF(x, y, x + w, y + h)
        postInvalidateOnAnimation()
    }

    fun clear() { boxes = emptyList(); postInvalidateOnAnimation() }

    override fun onDraw(canvas: Canvas) {
        super.onDraw(canvas)
        val vw = width.toFloat()
        val vh = height.toFloat()

        if (showIntrusionZone) {
            intrusionRect?.let { r ->
                val rr = RectF(r.left * vw, r.top * vh, r.right * vw, r.bottom * vh)
                canvas.drawRect(rr, zoneFill)
                canvas.drawRect(rr, zonePaint)
                canvas.drawText("RESTRICTED ZONE", rr.left + 6, rr.top - 8, Paint(labelPaint).apply { color = Color.parseColor("#FF8A93"); textSize = 24f })
            }
        }

        for (b in boxes) {
            val rect = RectF(b.left * vw, b.top * vh, b.right * vw, b.bottom * vh)
            val isIntrusion = showIntrusionZone && intrusionRect?.let { z ->
                val cx = (b.left + b.right) / 2f; val cy = (b.top + b.bottom) / 2f
                cx >= z.left && cx <= z.right && cy >= z.top && cy <= z.bottom
            } ?: false

            val paint = when {
                isIntrusion -> boxPaintIntrusion
                b.label == "person" -> boxPaintPerson
                b.label == "vehicle" -> boxPaintVehicle
                else -> boxPaintObject
            }
            val bg = when {
                isIntrusion -> labelBgIntrusion
                b.label == "person" -> labelBgPerson
                b.label == "vehicle" -> labelBgVehicle
                else -> labelBgObject
            }
            canvas.drawRect(rect, paint)
            val label = "${b.label.uppercase()} ${(b.confidence * 100).toInt()}%"
            val tw = labelPaint.measureText(label)
            val th = 34f
            val lx = rect.left
            val ly = (rect.top - th - 4).coerceAtLeast(0f)
            canvas.drawRect(lx, ly, lx + tw + 16, ly + th, bg)
            val lp = Paint(labelPaint)
            if (isIntrusion) lp.color = Color.WHITE
            canvas.drawText(label, lx + 8, ly + 24, lp)
        }
    }
}
