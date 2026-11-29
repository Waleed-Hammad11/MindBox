const fs = require('fs');
const path = require('path');
const {
  withDangerousMod,
  withMainActivity,
  withMainApplication,
} = require('@expo/config-plugins');

function buildModuleKotlin(pkg) {
  return `package ${pkg}

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.OpenableColumns
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.WritableArray
import com.facebook.react.bridge.WritableMap
import com.facebook.react.modules.core.DeviceEventManagerModule
import java.io.File
import java.io.FileOutputStream
import java.util.UUID

data class MindBoxShareItem(
  val uri: String?,
  val cacheUri: String?,
  val fileName: String?,
  val mimeType: String?,
  val content: String?,
  val subject: String?,
  val sizeBytes: Long?,
  val error: String? = null
) {
  fun toWritableMap(): WritableMap {
    val map = Arguments.createMap()
    if (uri != null) map.putString("uri", uri) else map.putNull("uri")
    if (cacheUri != null) map.putString("cacheUri", cacheUri) else map.putNull("cacheUri")
    if (fileName != null) map.putString("fileName", fileName) else map.putNull("fileName")
    if (mimeType != null) map.putString("mimeType", mimeType) else map.putNull("mimeType")
    if (content != null) map.putString("content", content) else map.putNull("content")
    if (subject != null) map.putString("subject", subject) else map.putNull("subject")
    if (sizeBytes != null) map.putDouble("sizeBytes", sizeBytes.toDouble()) else map.putNull("sizeBytes")
    if (error != null) map.putString("error", error)
    return map
  }
}

data class MindBoxShareBatch(
  val items: List<MindBoxShareItem>
) {
  fun toWritableMap(): WritableMap {
    val root = Arguments.createMap()
    val arr: WritableArray = Arguments.createArray()
    for (item in items) {
      arr.pushMap(item.toWritableMap())
    }
    root.putArray("items", arr)
    return root
  }
}

class MindBoxShareIntentModule(
  private val reactCtx: ReactApplicationContext
) : ReactContextBaseJavaModule(reactCtx) {

  init {
    activeContext = reactCtx
  }

  override fun getName(): String = "MindBoxShareIntent"

  override fun invalidate() {
    super.invalidate()
    if (activeContext === reactCtx) {
      activeContext = null
    }
    listenerCount = 0
  }

  @ReactMethod
  fun consumePendingShare(promise: Promise) {
    val batch = synchronized(lock) {
      val current = pendingBatch
      pendingBatch = null
      current
    }
    promise.resolve(batch?.toWritableMap())
  }

  @ReactMethod
  fun addListener(eventName: String) {
    if (eventName == EVENT_NAME) {
      listenerCount++
    }
  }

  @ReactMethod
  fun removeListeners(count: Int) {
    listenerCount = (listenerCount - count).coerceAtLeast(0)
  }

  companion object {
    private const val EVENT_NAME = "MindBoxShareReceived"
    private const val EXTRA_HANDLED = "com.mindbox.app.SHARE_HANDLED"
    private const val MAX_BYTES = 100L * 1024L * 1024L

    private val lock = Any()

    @Volatile
    private var pendingBatch: MindBoxShareBatch? = null

    @Volatile
    private var activeContext: ReactApplicationContext? = null

    @Volatile
    private var listenerCount: Int = 0

    fun handleIntent(activity: Activity, intent: Intent?) {
      if (intent == null) return
      if (intent.getBooleanExtra(EXTRA_HANDLED, false)) return

      val action = intent.action ?: return
      if (
        action != Intent.ACTION_SEND &&
        action != Intent.ACTION_SEND_MULTIPLE &&
        action != Intent.ACTION_VIEW
      ) return

      val extracted = extractShareBatch(activity, intent, action)
      if (extracted.isEmpty()) return

      intent.putExtra(EXTRA_HANDLED, true)
      if (action == Intent.ACTION_VIEW) {
        intent.data = null
      }

      val batch = MindBoxShareBatch(extracted)
      val ctx = activeContext
      if (ctx != null && listenerCount > 0 && (ctx.hasActiveReactInstance() || ctx.isBridgeless)) {
        try {
          ctx
            .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
            .emit(EVENT_NAME, batch.toWritableMap())
          return
        } catch (_: Throwable) {
          // Fall back to pending buffer if JS bridge is not ready yet.
        }
      }

      synchronized(lock) {
        pendingBatch = batch
      }
    }

    private fun extractShareBatch(
      activity: Activity,
      intent: Intent,
      action: String
    ): List<MindBoxShareItem> {
      val subject = intent.getStringExtra(Intent.EXTRA_SUBJECT)

      if (action == Intent.ACTION_VIEW) {
        val uri = intent.data ?: return emptyList()
        val scheme = uri.scheme?.lowercase()
        if (scheme != "content" && scheme != "file") {
          return emptyList()
        }
        return listOf(copyUriToCache(activity, uri, intent.type, subject))
      }

      if (action == Intent.ACTION_SEND) {
        val streamUri = getStreamUri(intent)
        if (streamUri != null) {
          return listOf(copyUriToCache(activity, streamUri, intent.type, subject))
        }
        val extraText = intent.getStringExtra(Intent.EXTRA_TEXT)
        if (!extraText.isNullOrBlank()) {
          return listOf(
            MindBoxShareItem(
              uri = null,
              cacheUri = null,
              fileName = null,
              mimeType = intent.type ?: "text/plain",
              content = extraText,
              subject = subject,
              sizeBytes = extraText.toByteArray(Charsets.UTF_8).size.toLong()
            )
          )
        }
        return emptyList()
      }

      if (action == Intent.ACTION_SEND_MULTIPLE) {
        val uris = getStreamUriList(intent)
        return uris.map { u -> copyUriToCache(activity, u, null, subject) }
      }

      return emptyList()
    }

    private fun getStreamUri(intent: Intent): Uri? {
      val parcelableUri = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
        intent.getParcelableExtra(Intent.EXTRA_STREAM, Uri::class.java)
      } else {
        @Suppress("DEPRECATION")
        intent.getParcelableExtra<Uri>(Intent.EXTRA_STREAM)
      }
      if (parcelableUri != null) return parcelableUri
      val clip = intent.clipData
      if (clip != null && clip.itemCount > 0) {
        return clip.getItemAt(0)?.uri
      }
      return null
    }

    private fun getStreamUriList(intent: Intent): List<Uri> {
      val out = ArrayList<Uri>()
      val list = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
        intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM, Uri::class.java)
      } else {
        @Suppress("DEPRECATION")
        intent.getParcelableArrayListExtra<Uri>(Intent.EXTRA_STREAM)
      }
      if (list != null) {
        out.addAll(list.filterNotNull())
      }
      if (out.isEmpty()) {
        val clip = intent.clipData
        if (clip != null) {
          for (i in 0 until clip.itemCount) {
            val u = clip.getItemAt(i)?.uri
            if (u != null) out.add(u)
          }
        }
      }
      return out
    }

    private fun copyUriToCache(
      activity: Activity,
      uri: Uri,
      intentMime: String?,
      subject: String?
    ): MindBoxShareItem {
      val resolver = activity.contentResolver
      val displayName = queryDisplayName(activity, uri) ?: uri.lastPathSegment ?: "shared_file"
      val resolvedMime = resolver.getType(uri) ?: intentMime

      val shareDir = File(activity.cacheDir, "mindbox-share")
      if (!shareDir.exists()) shareDir.mkdirs()

      val safeName = displayName.replace(Regex("[^A-Za-z0-9._-]"), "_").takeLast(90)
      val outFile = File(shareDir, "\${UUID.randomUUID()}_\$safeName")

      return try {
        val input = resolver.openInputStream(uri)
          ?: return MindBoxShareItem(
            uri = uri.toString(),
            cacheUri = null,
            fileName = displayName,
            mimeType = resolvedMime,
            content = null,
            subject = subject,
            sizeBytes = null,
            error = "Unable to open shared file stream."
          )

        var total = 0L
        input.use { src ->
          FileOutputStream(outFile).use { dst ->
            val buf = ByteArray(32 * 1024)
            while (true) {
              val read = src.read(buf)
              if (read == -1) break
              total += read
              if (total > MAX_BYTES) {
                outFile.delete()
                return MindBoxShareItem(
                  uri = uri.toString(),
                  cacheUri = null,
                  fileName = displayName,
                  mimeType = resolvedMime,
                  content = null,
                  subject = subject,
                  sizeBytes = total,
                  error = "File is too large to import (maximum 100 MB)."
                )
              }
              dst.write(buf, 0, read)
            }
          }
        }

        MindBoxShareItem(
          uri = uri.toString(),
          cacheUri = Uri.fromFile(outFile).toString(),
          fileName = displayName,
          mimeType = resolvedMime,
          content = null,
          subject = subject,
          sizeBytes = total
        )
      } catch (t: Throwable) {
        outFile.delete()
        MindBoxShareItem(
          uri = uri.toString(),
          cacheUri = null,
          fileName = displayName,
          mimeType = resolvedMime,
          content = null,
          subject = subject,
          sizeBytes = null,
          error = t.message ?: "Unable to read shared file."
        )
      }
    }

    private fun queryDisplayName(activity: Activity, uri: Uri): String? {
      if (uri.scheme?.lowercase() != "content") {
        return uri.lastPathSegment
      }
      return try {
        activity.contentResolver.query(
          uri,
          arrayOf(OpenableColumns.DISPLAY_NAME),
          null,
          null,
          null
        )?.use { cursor ->
          if (cursor.moveToFirst()) {
            val idx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
            if (idx >= 0) cursor.getString(idx) else null
          } else {
            null
          }
        }
      } catch (_: Throwable) {
        null
      }
    }
  }
}
`;
}

function buildPackageKotlin(pkg) {
  return `package ${pkg}

import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.uimanager.ViewManager

class MindBoxShareIntentPackage : ReactPackage {
  override fun createNativeModules(reactContext: ReactApplicationContext): List<NativeModule> {
    return listOf(MindBoxShareIntentModule(reactContext))
  }

  override fun createViewManagers(reactContext: ReactApplicationContext): List<ViewManager<*, *>> {
    return emptyList()
  }
}
`;
}

const withMindBoxShareIntent = (config) => {
  const pkg = config.android?.package || 'com.mindbox.app';
  const pkgPath = pkg.split('.');

  config = withDangerousMod(config, [
    'android',
    async (modConfig) => {
      const targetDir = path.join(
        modConfig.modRequest.platformProjectRoot,
        'app',
        'src',
        'main',
        'java',
        ...pkgPath,
      );
      fs.mkdirSync(targetDir, { recursive: true });
      fs.writeFileSync(
        path.join(targetDir, 'MindBoxShareIntentModule.kt'),
        buildModuleKotlin(pkg),
        'utf8',
      );
      fs.writeFileSync(
        path.join(targetDir, 'MindBoxShareIntentPackage.kt'),
        buildPackageKotlin(pkg),
        'utf8',
      );
      return modConfig;
    },
  ]);

  config = withMainApplication(config, (modConfig) => {
    let contents = modConfig.modResults.contents;
    if (!contents.includes('MindBoxShareIntentPackage()')) {
      contents = contents.replace(
        /(PackageList\(this\)\.packages\.apply\s*\{)/,
        '$1\n              add(MindBoxShareIntentPackage())',
      );
    }
    modConfig.modResults.contents = contents;
    return modConfig;
  });

  config = withMainActivity(config, (modConfig) => {
    let contents = modConfig.modResults.contents;
    if (!contents.includes('import android.content.Intent')) {
      contents = contents.replace(
        /import android\.os\.Bundle/,
        'import android.content.Intent\nimport android.os.Bundle',
      );
    }
    if (!contents.includes('MindBoxShareIntentModule.handleIntent')) {
      contents = contents.replace(
        /(setTheme\(R\.style\.AppTheme\);?)/,
        '$1\n    MindBoxShareIntentModule.handleIntent(this, intent)',
      );
      contents = contents.replace(
        /(override fun getMainComponentName\(\): String = "main")/,
        `override fun onNewIntent(intent: Intent) {
    MindBoxShareIntentModule.handleIntent(this, intent)
    setIntent(intent)
    super.onNewIntent(intent)
  }

  $1`,
      );
    }
    modConfig.modResults.contents = contents;
    return modConfig;
  });

  return config;
};

module.exports = withMindBoxShareIntent;
