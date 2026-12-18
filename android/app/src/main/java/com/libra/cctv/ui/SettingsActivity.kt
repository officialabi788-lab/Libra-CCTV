package com.libra.cctv.ui

import android.os.Bundle
import android.widget.Toast
import androidx.appcompat.app.AppCompatActivity
import androidx.lifecycle.lifecycleScope
import com.libra.cctv.LibraApp
import com.libra.cctv.databinding.ActivitySettingsBinding
import kotlinx.coroutines.launch

class SettingsActivity : AppCompatActivity() {
    private lateinit var binding: ActivitySettingsBinding

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        binding = ActivitySettingsBinding.inflate(layoutInflater)
        setContentView(binding.root)
        supportActionBar?.title = "Surveillance Settings"
        supportActionBar?.setDisplayHomeAsUpEnabled(true)

        lifecycleScope.launch {
            val dao = (application as LibraApp).database.cameraConfigDao()
            val c = dao.get() ?: com.libra.cctv.data.CameraConfigEntity()
            binding.etName.setText(c.name)
            binding.etLocation.setText(c.location)
            binding.sbSensitivity.progress = c.sensitivity
            binding.cbMotion.isChecked = c.motionEnabled
            binding.cbObject.isChecked = c.objectDetectionEnabled
            binding.cbRecording.isChecked = c.recordingEnabled
            binding.cbSound.isChecked = c.soundAlertEnabled
            binding.cbIntrusion.isChecked = c.intrusionZoneEnabled
            binding.etBotToken.setText(c.telegramBotToken)
            binding.etChatId.setText(c.telegramChatId)
            binding.etEmail.setText(c.emailTo)
            binding.cbTelegram.isChecked = c.telegramEnabled
            binding.cbEmail.isChecked = c.emailEnabled
            binding.tvSensitivity.text = "${c.sensitivity}%"
        }

        binding.sbSensitivity.setOnSeekBarChangeListener(object : android.widget.SeekBar.OnSeekBarChangeListener {
            override fun onProgressChanged(s: android.widget.SeekBar?, p: Int, f: Boolean) { binding.tvSensitivity.text = "${p}%" }
            override fun onStartTrackingTouch(s: android.widget.SeekBar?) {}
            override fun onStopTrackingTouch(s: android.widget.SeekBar?) {}
        })

        binding.btnSave.setOnClickListener {
            lifecycleScope.launch {
                val c = com.libra.cctv.data.CameraConfigEntity(
                    name = binding.etName.text.toString().ifBlank { "LIBRA-CAM-01" },
                    location = binding.etLocation.text.toString(),
                    sensitivity = binding.sbSensitivity.progress,
                    motionEnabled = binding.cbMotion.isChecked,
                    objectDetectionEnabled = binding.cbObject.isChecked,
                    recordingEnabled = binding.cbRecording.isChecked,
                    alertsEnabled = binding.cbSound.isChecked || binding.cbTelegram.isChecked || binding.cbEmail.isChecked,
                    soundAlertEnabled = binding.cbSound.isChecked,
                    telegramEnabled = binding.cbTelegram.isChecked && binding.etBotToken.text.toString().isNotBlank(),
                    telegramBotToken = binding.etBotToken.text.toString(),
                    telegramChatId = binding.etChatId.text.toString(),
                    emailEnabled = binding.cbEmail.isChecked && binding.etEmail.text.toString().isNotBlank(),
                    emailTo = binding.etEmail.text.toString(),
                    intrusionZoneEnabled = binding.cbIntrusion.isChecked
                )
                (application as LibraApp).database.cameraConfigDao().upsert(c)
                (application as LibraApp).supabase.upsertCameraHeartbeat(c.name, "online", org.json.JSONObject().apply {
                    put("sensitivity", c.sensitivity); put("motion_enabled", c.motionEnabled)
                    put("object_detection_enabled", c.objectDetectionEnabled); put("recording_enabled", c.recordingEnabled)
                }.toString())
                (application as LibraApp).supabase.insertAudit("UPDATE_SETTINGS", "camera_config", "{}")
                toast("Settings saved and synced")
                finish()
            }
        }
    }

    private fun toast(m: String) = Toast.makeText(this, m, Toast.LENGTH_SHORT).show()
    override fun onSupportNavigateUp(): Boolean { finish(); return true }
}
