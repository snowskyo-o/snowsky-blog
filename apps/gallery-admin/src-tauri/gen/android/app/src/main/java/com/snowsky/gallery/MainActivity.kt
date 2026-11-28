package com.snowsky.gallery

import android.net.Uri
import android.os.Bundle
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebView
import androidx.activity.enableEdgeToEdge
import com.luck.picture.lib.basic.PictureSelector
import com.luck.picture.lib.config.SelectMimeType
import com.luck.picture.lib.entity.LocalMedia
import com.luck.picture.lib.interfaces.OnResultCallbackListener
import java.io.File

class MainActivity : TauriActivity() {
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
          PictureSelector.create(this@MainActivity)
            .openGallery(SelectMimeType.ofImage())
            .setImageEngine(GlideEngine.create())
            .isDisplayCamera(true)
            .setMaxSelectNum(100)
            .forResult(object : OnResultCallbackListener<LocalMedia> {
              override fun onResult(result: ArrayList<LocalMedia>) {
                val uris = result.mapNotNull { media ->
                  val path = media.availablePath ?: return@mapNotNull null
                  if (path.startsWith("content://") || path.startsWith("file://")) Uri.parse(path)
                  else Uri.fromFile(File(path))
                }.toTypedArray<Uri?>()
                filePathCallback.onReceiveValue(if (uris.isEmpty()) null else uris)
              }

              override fun onCancel() {
                filePathCallback.onReceiveValue(null)
              }
            })
          return true
        }
        return defaultClient?.onShowFileChooser(view, filePathCallback, fileChooserParams) ?: false
      }

      override fun onProgressChanged(view: WebView?, newProgress: Int) {
        defaultClient?.onProgressChanged(view, newProgress)
      }
    }
  }
}
