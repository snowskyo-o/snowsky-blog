package com.snowsky.gallery

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.MediaStore
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebView
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts

class MainActivity : TauriActivity() {
  private var pendingFileCallback: ValueCallback<Array<Uri?>?>? = null

  private val imagePickerLauncher =
    registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
      val callback = pendingFileCallback
      pendingFileCallback = null
      if (callback == null) return@registerForActivityResult

      if (result.resultCode != Activity.RESULT_OK || result.data == null) {
        callback.onReceiveValue(null)
        return@registerForActivityResult
      }

      val data = result.data!!
      val uris = mutableListOf<Uri?>()
      val clip = data.clipData
      if (clip != null) {
        for (i in 0 until clip.itemCount) {
          uris.add(clip.getItemAt(i).uri)
        }
      } else if (data.data != null) {
        uris.add(data.data)
      }
      callback.onReceiveValue(if (uris.isEmpty()) null else uris.toTypedArray())
    }

  override fun onCreate(savedInstanceState: Bundle?) {
    enableEdgeToEdge()
    super.onCreate(savedInstanceState)
  }

  override fun onWebViewCreate(webView: WebView) {
    super.onWebViewCreate(webView)
    val defaultClient = webView.webChromeClient
    webView.webChromeClient = object : WebChromeClient() {
      override fun onShowFileChooser(
        view: WebView,
        filePathCallback: ValueCallback<Array<Uri?>?>,
        fileChooserParams: FileChooserParams
      ): Boolean {
        val acceptsImages = fileChooserParams.acceptTypes.any { it.startsWith("image/") }
        if (acceptsImages && !fileChooserParams.isCaptureEnabled) {
          val pickerIntent = createGalleryIntent()
          if (pickerIntent.resolveActivity(packageManager) != null) {
            pendingFileCallback?.onReceiveValue(null)
            pendingFileCallback = filePathCallback
            imagePickerLauncher.launch(pickerIntent)
            return true
          }
        }
        return defaultClient?.onShowFileChooser(view, filePathCallback, fileChooserParams) ?: false
      }

      override fun onProgressChanged(view: WebView?, newProgress: Int) {
        defaultClient?.onProgressChanged(view, newProgress)
      }
    }
  }

  private fun createGalleryIntent(): Intent {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      return Intent(MediaStore.ACTION_PICK_IMAGES).apply {
        type = "image/*"
        putExtra(MediaStore.EXTRA_PICK_IMAGES_MAX, 100)
      }
    }
    return Intent(Intent.ACTION_PICK, MediaStore.Images.Media.EXTERNAL_CONTENT_URI).apply {
      type = "image/*"
      putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true)
    }
  }
}
