package com.libra.cctv.ui

import android.content.Intent
import android.os.Bundle
import android.view.View
import android.widget.Toast
import androidx.appcompat.app.AppCompatActivity
import androidx.lifecycle.lifecycleScope
import com.libra.cctv.LibraApp
import com.libra.cctv.databinding.ActivityLoginBinding
import com.libra.cctv.util.SessionManager
import kotlinx.coroutines.launch

class LoginActivity : AppCompatActivity() {
    private lateinit var binding: ActivityLoginBinding
    private lateinit var session: SessionManager

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        binding = ActivityLoginBinding.inflate(layoutInflater)
        setContentView(binding.root)
        session = SessionManager(this)

        if (session.isLoggedIn()) {
            goMain(); return
        }

        val configured = (application as LibraApp).supabase.isConfigured()
        binding.tvConfigNote.visibility = if (configured) View.GONE else View.VISIBLE

        binding.btnSignIn.setOnClickListener {
            val email = binding.etEmail.text.toString().trim()
            val pass = binding.etPassword.text.toString()
            if (email.isBlank() || pass.isBlank()) {
                toast("Enter email and password"); return@setOnClickListener
            }
            if (!configured) {
                // Offline/local demo mode: allow local admin login for device testing
                if (email == "admin@libra.local" && pass == "libra1234") {
                    session.userEmail = email
                    session.userId = "local-admin"
                    session.userRole = "admin"
                    session.accessToken = "local-session"
                    goMain()
                } else {
                    toast("Supabase not configured. Use admin@libra.local / libra1234 for local demo, or configure BuildConfig Supabase values.")
                }
                return@setOnClickListener
            }
            setLoading(true)
            lifecycleScope.launch {
                val res = (application as LibraApp).supabase.signIn(email, pass)
                setLoading(false)
                res.onSuccess {
                    (application as LibraApp).supabase.insertAudit("LOGIN", "android_app", """{"email":"$email"}""")
                    goMain()
                }.onFailure { toast(it.message ?: "Login failed") }
            }
        }

        binding.btnOfflineDemo.setOnClickListener {
            // Explicit local-only mode for testing camera/AI without backend
            session.userEmail = "operator@local"
            session.userId = "local-operator"
            session.userRole = "operator"
            session.accessToken = "local-session"
            goMain()
        }
    }

    private fun setLoading(loading: Boolean) {
        binding.btnSignIn.isEnabled = !loading
        binding.progress.visibility = if (loading) View.VISIBLE else View.GONE
        binding.btnSignIn.text = if (loading) "AUTHENTICATING..." else "SECURE SIGN IN"
    }

    private fun goMain() {
        startActivity(Intent(this, MainActivity::class.java))
        finish()
    }

    private fun toast(msg: String) = Toast.makeText(this, msg, Toast.LENGTH_LONG).show()
}
