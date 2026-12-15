package expo.modules.sharewithtext

import android.content.ClipData
import android.content.Intent
import android.net.Uri
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Android's share sheet for a saved file together with text: one ACTION_SEND with the file (EXTRA_STREAM, read access
 * granted to whichever app is picked) and the post's text (EXTRA_TEXT), which chat apps take as the caption.
 * expo-sharing shares a file alone, and React Native's Share shares text alone.
 */
class ShareWithTextModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("ShareWithText")

    AsyncFunction("shareFile") { contentUri: String, mimeType: String, text: String, title: String, promise: Promise ->
      val activity = appContext.currentActivity ?: throw Exceptions.MissingActivity()
      val uri = Uri.parse(contentUri)
      val send = Intent(Intent.ACTION_SEND).apply {
        type = mimeType
        putExtra(Intent.EXTRA_STREAM, uri)
        putExtra(Intent.EXTRA_TEXT, text)
        // The clip carries the read grant through the chooser to the app that is picked.
        clipData = ClipData.newRawUri(null, uri)
        addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
      }
      val chooser = Intent.createChooser(send, title).apply { addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION) }
      activity.startActivity(chooser)
      promise.resolve(null)
    }.runOnQueue(Queues.MAIN)
  }
}
