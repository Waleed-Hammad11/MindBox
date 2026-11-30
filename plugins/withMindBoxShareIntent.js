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
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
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
import java.util.ArrayDeque
import java.util.UUID
import java.util.WeakHashMap
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors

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

private data class CapturedShareRequest(
  val action: String,
  val intentType: String?,
  val subject: String?,
  val viewUri: Uri?,
  val streamUris: List<Uri>,
  val extraText: String?
)

class MindBoxShareIntentModule(
  private val reactCtx: ReactApplicationContext
) : ReactContextBaseJavaModule(reactCtx) {

  init {
    synchronized(lock) {
      activeContext = reactCtx
    }
    shareExecutor.execute {
      cleanupStaleShareCache(reactCtx.applicationContext)
    }
  }

  override fun getName(): String = "MindBoxShareIntent"

  override fun invalidate() {
    super.invalidate()
    synchronized(lock) {
      if (activeContext === reactCtx) {
        activeContext = null
        listenerCount = 0
      }
    }
  }

  @ReactMethod
  fun consumePendingShare(promise: Promise) {
    val batch = synchronized(lock) {
      if (pendingBatches.isEmpty()) null else pendingBatches.removeFirst()
    }
    promise.resolve(batch?.toWritableMap())
  }

  @ReactMethod
  fun addListener(eventName: String) {
    if (eventName == EVENT_NAME) {
      synchronized(lock) {
        listenerCount++
      }
    }
  }

  @ReactMethod
  fun removeListeners(count: Int) {
    synchronized(lock) {
      listenerCount = (listenerCount - count).coerceAtLeast(0)
    }
  }

  companion object {
    private const val EVENT_NAME = "MindBoxShareReceived"
    private const val EXTRA_HANDLED = "com.mindbox.app.SHARE_HANDLED"
    private const val MAX_TEXT_BYTES = 10L * 1024L * 1024L
    private const val MAX_ATTACHMENT_BYTES = 100L * 1024L * 1024L
    private const val MAX_BATCH_BYTES = 150L * 1024L * 1024L
    private const val MAX_PENDING_BATCHES = 16
    private const val STALE_CACHE_MAX_AGE_MS = 24L * 60L * 60L * 1000L

    private val TEXT_MIME_TYPES = setOf(
      "text/html",
      "application/xhtml+xml",
      "text/markdown",
      "text/x-markdown",
      "text/plain"
    )
    private val TEXT_EXTENSIONS = setOf(
      ".md",
      ".markdown",
      ".mdown",
      ".mkd",
      ".txt",
      ".html",
      ".htm",
      ".xhtml"
    )
    private val KNOWN_ATTACHMENT_EXTENSIONS = setOf(
      ".pdf",
      ".png", ".jpg", ".jpeg", ".webp", ".gif", ".bmp", ".heic", ".heif",
      ".doc", ".docx", ".odt", ".rtf",
      ".ppt", ".pptx", ".odp", ".pps", ".ppsx",
      ".xls", ".xlsx", ".ods", ".csv", ".tsv",
      ".json", ".xml", ".yaml", ".yml", ".sql", ".log", ".ini", ".env",
      ".zip"
    )

    private val lock = Any()
    private val pendingBatches = ArrayDeque<MindBoxShareBatch>()
    private val inFlightIntents = WeakHashMap<Intent, Boolean>()
    private val shareExecutor: ExecutorService = Executors.newSingleThreadExecutor()
    private val mainHandler = Handler(Looper.getMainLooper())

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

      val captured = captureShareRequest(intent, action) ?: return
      if (action == Intent.ACTION_VIEW) {
        // Clear data immediately on the UI thread before React Native Linking inspects it.
        intent.data = null
      }

      synchronized(lock) {
        if (inFlightIntents.containsKey(intent)) return
        inFlightIntents[intent] = true
      }

      val appContext = activity.applicationContext
      shareExecutor.execute {
        var handled = false
        try {
          cleanupStaleShareCache(appContext)
          val extracted = extractShareBatch(appContext, captured)
          if (extracted.isNotEmpty()) {
            val batch = MindBoxShareBatch(extracted)
            handled = emitOrEnqueueBatch(batch)
            if (!handled) {
              deleteBatchCacheFiles(batch)
            }
          }
        } catch (_: Throwable) {
          // Never crash background share worker
        } finally {
          mainHandler.post {
            try {
              if (handled) {
                intent.putExtra(EXTRA_HANDLED, true)
              }
            } catch (_: Throwable) {
              // Ignore intent mutation failure if activity is already torn down
            } finally {
              synchronized(lock) {
                inFlightIntents.remove(intent)
              }
            }
          }
        }
      }
    }

    private fun captureShareRequest(intent: Intent, action: String): CapturedShareRequest? {
      val intentType = intent.type
      val subject = intent.getStringExtra(Intent.EXTRA_SUBJECT)

      if (action == Intent.ACTION_VIEW) {
        val uri = intent.data ?: return null
        val scheme = uri.scheme?.lowercase()
        if (scheme != "content" && scheme != "file") {
          return null
        }
        return CapturedShareRequest(
          action = action,
          intentType = intentType,
          subject = subject,
          viewUri = uri,
          streamUris = emptyList(),
          extraText = null
        )
      }

      if (action == Intent.ACTION_SEND) {
        val streamUri = getStreamUri(intent)
        if (streamUri != null) {
          return CapturedShareRequest(
            action = action,
            intentType = intentType,
            subject = subject,
            viewUri = null,
            streamUris = listOf(streamUri),
            extraText = null
          )
        }
        val extraText = intent.getStringExtra(Intent.EXTRA_TEXT)
        if (!extraText.isNullOrBlank()) {
          return CapturedShareRequest(
            action = action,
            intentType = intentType,
            subject = subject,
            viewUri = null,
            streamUris = emptyList(),
            extraText = extraText
          )
        }
        return null
      }

      if (action == Intent.ACTION_SEND_MULTIPLE) {
        val uris = getStreamUriList(intent)
        if (uris.isEmpty()) return null
        return CapturedShareRequest(
          action = action,
          intentType = intentType,
          subject = subject,
          viewUri = null,
          streamUris = uris,
          extraText = null
        )
      }

      return null
    }

    private fun emitOrEnqueueBatch(batch: MindBoxShareBatch): Boolean {
      val (ctx, hasListeners) = synchronized(lock) {
        Pair(activeContext, listenerCount > 0)
      }
      if (ctx != null && hasListeners && (ctx.hasActiveReactInstance() || ctx.isBridgeless)) {
        try {
          ctx.emitDeviceEvent(EVENT_NAME, batch.toWritableMap())
          return true
        } catch (_: Throwable) {
          try {
            ctx
              .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
              .emit(EVENT_NAME, batch.toWritableMap())
            return true
          } catch (_: Throwable) {
            // Fall back to pending queue if JS bridge is not ready yet.
          }
        }
      }

      return synchronized(lock) {
        if (pendingBatches.size >= MAX_PENDING_BATCHES) {
          false
        } else {
          pendingBatches.addLast(batch)
          true
        }
      }
    }

    private fun extractShareBatch(
      context: Context,
      req: CapturedShareRequest
    ): List<MindBoxShareItem> {
      if (req.action == Intent.ACTION_VIEW) {
        val uri = req.viewUri ?: return emptyList()
        return listOf(copyUriToCache(context, uri, req.intentType, req.subject, MAX_BATCH_BYTES))
      }

      if (req.action == Intent.ACTION_SEND) {
        val streamUri = req.streamUris.firstOrNull()
        if (streamUri != null) {
          return listOf(
            copyUriToCache(context, streamUri, req.intentType, req.subject, MAX_BATCH_BYTES)
          )
        }
        val extraText = req.extraText
        if (!extraText.isNullOrBlank()) {
          val utf8Bytes = extraText.toByteArray(Charsets.UTF_8).size.toLong()
          if (utf8Bytes > MAX_TEXT_BYTES) {
            return listOf(
              MindBoxShareItem(
                uri = null,
                cacheUri = null,
                fileName = null,
                mimeType = req.intentType ?: "text/plain",
                content = null,
                subject = req.subject,
                sizeBytes = utf8Bytes,
                error = "File is too large to import (maximum 10 MB)."
              )
            )
          }
          return listOf(
            MindBoxShareItem(
              uri = null,
              cacheUri = null,
              fileName = null,
              mimeType = req.intentType ?: "text/plain",
              content = extraText,
              subject = req.subject,
              sizeBytes = utf8Bytes
            )
          )
        }
        return emptyList()
      }

      if (req.action == Intent.ACTION_SEND_MULTIPLE) {
        var remainingBatchBytes = MAX_BATCH_BYTES
        val out = ArrayList<MindBoxShareItem>(req.streamUris.size)
        for (u in req.streamUris) {
          val item = copyUriToCache(context, u, req.intentType, req.subject, remainingBatchBytes)
          if (item.cacheUri != null && item.sizeBytes != null) {
            remainingBatchBytes = (remainingBatchBytes - item.sizeBytes).coerceAtLeast(0L)
          }
          out.add(item)
        }
        return out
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

    private fun isTextShareItem(fileName: String?, mimeType: String?): Boolean {
      val cleanName = (fileName ?: "").substringBefore('?').substringBefore('#').trim()
      val base = cleanName.substringAfterLast('/', cleanName.substringAfterLast('\\\\'))
      val dotIdx = base.lastIndexOf('.')
      val ext = if (dotIdx > 0) base.substring(dotIdx).lowercase() else ""
      if (TEXT_EXTENSIONS.contains(ext)) return true
      if (KNOWN_ATTACHMENT_EXTENSIONS.contains(ext) || KNOWN_ATTACHMENT_EXTENSIONS.contains(base.lowercase())) {
        return false
      }
      val normalizedMime = (mimeType ?: "").lowercase().substringBefore(';').trim()
      return TEXT_MIME_TYPES.contains(normalizedMime)
    }

    private fun copyUriToCache(
      context: Context,
      uri: Uri,
      intentMime: String?,
      subject: String?,
      remainingBatchBytes: Long
    ): MindBoxShareItem {
      val resolver = context.contentResolver
      val displayName = queryDisplayName(context, uri) ?: uri.lastPathSegment ?: "shared_file"
      val resolvedMime = try {
        resolver.getType(uri)
      } catch (_: Throwable) {
        null
      } ?: intentMime

      if (remainingBatchBytes <= 0L) {
        return MindBoxShareItem(
          uri = uri.toString(),
          cacheUri = null,
          fileName = displayName,
          mimeType = resolvedMime,
          content = null,
          subject = subject,
          sizeBytes = null,
          error = "Shared batch exceeds maximum total size (150 MB)."
        )
      }

      val isText = isTextShareItem(displayName, resolvedMime)
      val itemMaxBytes = if (isText) MAX_TEXT_BYTES else MAX_ATTACHMENT_BYTES
      val itemMaxLabel = if (isText) "10 MB" else "100 MB"

      val shareDir = File(context.cacheDir, "mindbox-share")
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
        var capError: String? = null
        input.use { src ->
          FileOutputStream(outFile).use { dst ->
            val buf = ByteArray(32 * 1024)
            while (true) {
              val read = src.read(buf)
              if (read == -1) break
              total += read
              if (total > itemMaxBytes) {
                capError = "File is too large to import (maximum \$itemMaxLabel)."
                break
              }
              if (total > remainingBatchBytes) {
                capError = "Shared batch exceeds maximum total size (150 MB)."
                break
              }
              dst.write(buf, 0, read)
            }
          }
        }

        if (capError != null) {
          outFile.delete()
          return MindBoxShareItem(
            uri = uri.toString(),
            cacheUri = null,
            fileName = displayName,
            mimeType = resolvedMime,
            content = null,
            subject = subject,
            sizeBytes = total,
            error = capError
          )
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

    private fun deleteBatchCacheFiles(batch: MindBoxShareBatch) {
      for (item in batch.items) {
        val uriStr = item.cacheUri ?: continue
        try {
          val path = Uri.parse(uriStr).path ?: continue
          val file = File(path)
          if (file.exists()) {
            file.delete()
          }
        } catch (_: Throwable) {
        }
      }
    }

    private fun cleanupStaleShareCache(context: Context) {
      try {
        val shareDir = File(context.cacheDir, "mindbox-share")
        if (!shareDir.exists() || !shareDir.isDirectory) return
        val cutoff = System.currentTimeMillis() - STALE_CACHE_MAX_AGE_MS
        val activePaths = synchronized(lock) {
          pendingBatches
            .flatMap { it.items }
            .mapNotNull { it.cacheUri?.let { uriStr -> Uri.parse(uriStr).path } }
            .toSet()
        }
        val files = shareDir.listFiles() ?: return
        for (f in files) {
          if (f.isFile && f.lastModified() < cutoff && !activePaths.contains(f.absolutePath)) {
            f.delete()
          }
        }
      } catch (_: Throwable) {
      }
    }

    private fun queryDisplayName(context: Context, uri: Uri): String? {
      if (uri.scheme?.lowercase() != "content") {
        return uri.lastPathSegment
      }
      return try {
        context.contentResolver.query(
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
