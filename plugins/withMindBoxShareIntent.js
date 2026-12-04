const fs = require('fs');
const path = require('path');
const {
  AndroidConfig,
  withAndroidManifest,
  withDangerousMod,
  withMainActivity,
  withMainApplication,
} = require('@expo/config-plugins');

function buildModuleKotlin(pkg) {
  return `package ${pkg}

import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.ClipData
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.provider.OpenableColumns
import androidx.core.content.FileProvider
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
  val error: String? = null,
  val action: String? = null,
  val extraTitle: String? = null,
  val clipLabel: String? = null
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
    if (action != null) map.putString("action", action) else map.putNull("action")
    if (extraTitle != null) map.putString("extraTitle", extraTitle) else map.putNull("extraTitle")
    if (clipLabel != null) map.putString("clipLabel", clipLabel) else map.putNull("clipLabel")
    return map
  }
}

data class MindBoxShareBatch(
  val action: String,
  val items: List<MindBoxShareItem>
) {
  fun toWritableMap(): WritableMap {
    val root = Arguments.createMap()
    root.putString("action", action)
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
  val extraTitle: String?,
  val clipLabel: String?,
  val viewUri: Uri?,
  val streamUris: List<Uri>,
  val extraText: String?
)

private data class UriColumnMetadata(
  val displayName: String? = null,
  val title: String? = null,
  val dataBasename: String? = null,
  val sizeBytes: Long? = null
)

class MindBoxShareIntentModule(
  private val reactCtx: ReactApplicationContext
) : ReactContextBaseJavaModule(reactCtx) {

  init {
    synchronized(lock) {
      if (activeContext !== reactCtx) {
        activeContext = reactCtx
        listenerCount = 0
      }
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
  fun inspectContentUri(uriString: String, promise: Promise) {
    if (uriString.isBlank()) {
      promise.resolve(null)
      return
    }
    val appContext = reactCtx.applicationContext
    metadataExecutor.execute {
      try {
        val uri = Uri.parse(uriString)
        if (isPrivateAppSandboxUri(appContext, uri)) {
          promise.resolve(null)
          return@execute
        }
        val resolver = appContext.contentResolver
        val mimeType = try {
          resolver.getType(uri)
        } catch (_: Throwable) {
          null
        }
        val meta = queryUriMetadata(appContext, uri)
        val fileName = resolveShareDisplayName(appContext, uri, mimeType, null, null, null, meta)
        val map = Arguments.createMap()
        map.putString("fileName", fileName)
        if (mimeType != null) map.putString("mimeType", mimeType) else map.putNull("mimeType")
        if (meta.sizeBytes != null) {
          map.putDouble("sizeBytes", meta.sizeBytes.toDouble())
        } else {
          map.putNull("sizeBytes")
        }
        promise.resolve(map)
      } catch (_: Throwable) {
        promise.resolve(null)
      }
    }
  }

  @ReactMethod
  fun getInstalledShareTargets(promise: Promise) {
    try {
      val appCtx = reactCtx.applicationContext
      val pm = appCtx.packageManager
      val candidates = listOf(
        Triple("whatsapp", "com.whatsapp", "WhatsApp"),
        Triple("whatsapp_business", "com.whatsapp.w4b", "WhatsApp Business"),
        Triple("telegram", "org.telegram.messenger", "Telegram"),
        Triple("telegram_web", "org.telegram.messenger.web", "Telegram"),
        Triple("telegram_x", "org.thunderdog.challegram", "Telegram X"),
        Triple("gmail", "com.google.android.gm", "Gmail"),
        Triple("discord", "com.discord", "Discord")
      )

      val results = Arguments.createArray()
      val seenPackages = HashSet<String>()
      for ((id, pkgName, fallbackLabel) in candidates) {
        if (!seenPackages.add(pkgName)) continue
        val probe = Intent(Intent.ACTION_SEND).apply {
          type = "*/*"
          setPackage(pkgName)
        }
        val textProbe = Intent(Intent.ACTION_SEND).apply {
          type = "text/plain"
          setPackage(pkgName)
        }
        val match = pm.queryIntentActivities(probe, PackageManager.MATCH_DEFAULT_ONLY).firstOrNull()
          ?: pm.queryIntentActivities(textProbe, PackageManager.MATCH_DEFAULT_ONLY).firstOrNull()
        if (match != null) {
          val label = try {
            pm.getApplicationLabel(match.activityInfo.applicationInfo)?.toString()?.trim()
              ?.takeIf { it.isNotEmpty() } ?: fallbackLabel
          } catch (_: Throwable) {
            fallbackLabel
          }
          val item = Arguments.createMap()
          item.putString("id", id)
          item.putString("packageName", pkgName)
          item.putString("label", label)
          results.pushMap(item)
        }
      }
      promise.resolve(results)
    } catch (t: Throwable) {
      promise.reject("SHARE_TARGETS_ERROR", t.message ?: "Unable to inspect installed share apps", t)
    }
  }

  private fun launchIntentSafely(intent: Intent, fallbackChooserTitle: String? = null) {
    val activity = reactCtx.currentActivity
    if (activity != null) {
      try {
        activity.startActivity(intent)
        return
      } catch (e: ActivityNotFoundException) {
        if (intent.\`package\` == null) throw e
        val chooserIntent = Intent(intent).apply { setPackage(null) }
        val chooser = Intent.createChooser(chooserIntent, fallbackChooserTitle ?: "Share")
        activity.startActivity(chooser)
        return
      }
    }
    val appCtx = reactCtx.applicationContext
    val fallbackIntent = Intent(intent).apply { addFlags(Intent.FLAG_ACTIVITY_NEW_TASK) }
    try {
      appCtx.startActivity(fallbackIntent)
    } catch (e: ActivityNotFoundException) {
      if (fallbackIntent.\`package\` == null) throw e
      val chooserIntent = Intent(fallbackIntent).apply { setPackage(null) }
      val chooser = Intent.createChooser(chooserIntent, fallbackChooserTitle ?: "Share").apply {
        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      }
      appCtx.startActivity(chooser)
    }
  }

  @ReactMethod
  fun shareTextToApp(
    text: String,
    subject: String?,
    packageName: String?,
    dialogTitle: String?,
    promise: Promise
  ) {
    try {
      val sendIntent = Intent(Intent.ACTION_SEND).apply {
        type = "text/plain"
        putExtra(Intent.EXTRA_TEXT, text)
        if (!subject.isNullOrBlank()) {
          putExtra(Intent.EXTRA_SUBJECT, subject)
        }
        if (!packageName.isNullOrBlank()) {
          setPackage(packageName)
        }
      }
      val resolved = if (packageName.isNullOrBlank()) {
        Intent.createChooser(sendIntent, dialogTitle ?: subject ?: "Share")
      } else {
        sendIntent
      }
      launchIntentSafely(resolved, dialogTitle ?: subject ?: "Share")
      promise.resolve(true)
    } catch (t: Throwable) {
      promise.reject("SHARE_TEXT_FAILED", t.message ?: "Unable to share text", t)
    }
  }

  @ReactMethod
  fun shareFileToApp(
    localUri: String,
    mimeType: String?,
    caption: String?,
    dialogTitle: String?,
    packageName: String?,
    promise: Promise
  ) {
    try {
      val appCtx = reactCtx.applicationContext
      val parsed = Uri.parse(localUri)
      val filePath = when (parsed.scheme?.lowercase()) {
        "file", null -> parsed.path
        else -> null
      } ?: throw IllegalArgumentException("Only local file:// URIs can be shared.")

      val file = File(filePath)
      if (!file.exists() || !file.isFile) {
        throw IllegalArgumentException("File no longer exists on device.")
      }

      val canonicalFile = file.canonicalFile
      val allowedRoots = listOfNotNull(
        appCtx.filesDir?.canonicalFile,
        appCtx.cacheDir?.canonicalFile,
        appCtx.getExternalFilesDir(null)?.canonicalFile,
        appCtx.externalCacheDir?.canonicalFile
      )
      val isWithinAppStorage = allowedRoots.any { root ->
        canonicalFile.path == root.path || canonicalFile.path.startsWith(root.path + File.separator)
      }
      if (!isWithinAppStorage) {
        throw SecurityException("Refusing to share file outside MindBox storage.")
      }

      val authority = "\${appCtx.packageName}.SharingFileProvider"
      val contentUri = FileProvider.getUriForFile(appCtx, authority, file)
      val effectiveMime = mimeType?.trim()?.takeIf { it.isNotEmpty() } ?: "*/*"

      val sendIntent = Intent(Intent.ACTION_SEND).apply {
        putExtra(Intent.EXTRA_STREAM, contentUri)
        setTypeAndNormalize(effectiveMime)
        clipData = ClipData.newRawUri(dialogTitle ?: file.name, contentUri)
        addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        if (!caption.isNullOrBlank()) {
          putExtra(Intent.EXTRA_TEXT, caption)
        }
        if (!dialogTitle.isNullOrBlank()) {
          putExtra(Intent.EXTRA_SUBJECT, dialogTitle)
        }
        if (!packageName.isNullOrBlank()) {
          setPackage(packageName)
        }
      }

      val pm = appCtx.packageManager
      if (!packageName.isNullOrBlank()) {
        try {
          appCtx.grantUriPermission(packageName, contentUri, Intent.FLAG_GRANT_READ_URI_PERMISSION)
        } catch (_: Throwable) {
          // Best-effort explicit grant alongside FLAG_GRANT_READ_URI_PERMISSION
        }
        launchIntentSafely(sendIntent, dialogTitle ?: file.name)
      } else {
        val matches = pm.queryIntentActivities(sendIntent, PackageManager.MATCH_DEFAULT_ONLY)
        for (info in matches) {
          try {
            appCtx.grantUriPermission(
              info.activityInfo.packageName,
              contentUri,
              Intent.FLAG_GRANT_READ_URI_PERMISSION
            )
          } catch (_: Throwable) {
            // Ignore per-package permission grant failures
          }
        }
        val chooser = Intent.createChooser(sendIntent, dialogTitle ?: file.name).apply {
          addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        launchIntentSafely(chooser, dialogTitle ?: file.name)
      }
      promise.resolve(true)
    } catch (t: Throwable) {
      promise.reject("SHARE_FILE_FAILED", t.message ?: "Unable to share file", t)
    }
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
      ".ppt", ".pptx", ".pptm", ".odp", ".pps", ".ppsx",
      ".xls", ".xlsx", ".xlsm", ".ods", ".csv", ".tsv",
      ".json", ".xml", ".yaml", ".yml", ".sql", ".log", ".ini", ".env",
      ".zip"
    )

    private val UUID_STEM_RE =
      Regex("^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$")
    private val HEX_HASH_STEM_RE = Regex("^[0-9a-fA-F]{20,}$")
    private val NUMERIC_ID_STEM_RE = Regex("^\\\\d{6,}$")
    private val MIME_TO_EXTENSION = mapOf(
      "text/html" to ".html",
      "application/xhtml+xml" to ".xhtml",
      "text/markdown" to ".md",
      "text/x-markdown" to ".md",
      "text/plain" to ".txt",
      "application/pdf" to ".pdf",
      "image/png" to ".png",
      "image/jpeg" to ".jpg",
      "image/webp" to ".webp",
      "image/gif" to ".gif",
      "image/bmp" to ".bmp",
      "image/x-ms-bmp" to ".bmp",
      "image/heic" to ".heic",
      "image/heif" to ".heif",
      "application/msword" to ".doc",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document" to ".docx",
      "application/vnd.oasis.opendocument.text" to ".odt",
      "application/rtf" to ".rtf",
      "text/rtf" to ".rtf",
      "application/vnd.ms-powerpoint" to ".ppt",
      "application/vnd.openxmlformats-officedocument.presentationml.presentation" to ".pptx",
      "application/vnd.ms-powerpoint.presentation.macroenabled.12" to ".pptm",
      "application/vnd.openxmlformats-officedocument.presentationml.slideshow" to ".ppsx",
      "application/vnd.ms-powerpoint.slideshow.macroenabled.12" to ".pps",
      "application/mspowerpoint" to ".pps",
      "application/vnd.oasis.opendocument.presentation" to ".odp",
      "application/vnd.ms-excel" to ".xls",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" to ".xlsx",
      "application/vnd.ms-excel.sheet.macroenabled.12" to ".xlsm",
      "application/vnd.oasis.opendocument.spreadsheet" to ".ods",
      "text/csv" to ".csv",
      "text/tab-separated-values" to ".tsv",
      "application/json" to ".json",
      "application/xml" to ".xml",
      "text/xml" to ".xml",
      "application/zip" to ".zip"
    )

    private val lock = Any()
    private val pendingBatches = ArrayDeque<MindBoxShareBatch>()
    private val inFlightIntents = WeakHashMap<Intent, Boolean>()
    private val shareExecutor: ExecutorService = Executors.newSingleThreadExecutor()
    private val metadataExecutor: ExecutorService = Executors.newFixedThreadPool(2)

    @Volatile
    private var activeContext: ReactApplicationContext? = null

    @Volatile
    private var listenerCount: Int = 0

    fun handleIntent(activity: Activity, intent: Intent?) {
      if (intent == null) return
      if ((intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0) return
      if (intent.getBooleanExtra(EXTRA_HANDLED, false)) return

      val action = intent.action ?: return
      if (
        action != Intent.ACTION_SEND &&
        action != Intent.ACTION_SEND_MULTIPLE &&
        action != Intent.ACTION_VIEW
      ) return

      val appContext = activity.applicationContext
      val captured = captureShareRequest(appContext, intent, action) ?: return
      if (action == Intent.ACTION_VIEW) {
        // Clear data immediately on the UI thread after validating scheme/sandbox before Linking inspects it.
        intent.data = null
      }
      intent.putExtra(EXTRA_HANDLED, true)
      activity.setIntent(intent)

      synchronized(lock) {
        if (inFlightIntents.containsKey(intent)) return
        inFlightIntents[intent] = true
      }

      shareExecutor.execute {
        try {
          cleanupStaleShareCache(appContext)
          val extracted = extractShareBatch(appContext, captured)
          if (extracted.isNotEmpty()) {
            val batch = MindBoxShareBatch(captured.action, extracted)
            val enqueuedOrEmitted = emitOrEnqueueBatch(batch)
            if (!enqueuedOrEmitted) {
              deleteBatchCacheFiles(batch)
            }
          }
        } catch (_: Throwable) {
          // Never crash background share worker
        } finally {
          synchronized(lock) {
            inFlightIntents.remove(intent)
          }
        }
      }
    }

    private fun normalizeIntentAction(intentAction: String): String? {
      return when (intentAction) {
        Intent.ACTION_VIEW -> "view"
        Intent.ACTION_SEND -> "send"
        Intent.ACTION_SEND_MULTIPLE -> "send_multiple"
        else -> null
      }
    }

    private fun isPrivateAppSandboxUri(context: Context, uri: Uri): Boolean {
      if (uri.scheme?.lowercase() != "file") return false
      val rawPath = uri.path ?: return true
      return try {
        val targetCanonical = File(rawPath).canonicalPath
        val protectedRoots = listOfNotNull(
          context.applicationInfo?.dataDir,
          context.filesDir?.path,
          context.cacheDir?.path,
          context.codeCacheDir?.path,
          context.noBackupFilesDir?.path,
          context.getDatabasePath("mindbox.db")?.parentFile?.path
        )
        protectedRoots.any { root ->
          val rootCanonical = File(root).canonicalPath
          targetCanonical == rootCanonical ||
            targetCanonical.startsWith(rootCanonical + File.separator)
        }
      } catch (_: Throwable) {
        true
      }
    }

    private fun captureShareRequest(
      context: Context,
      intent: Intent,
      intentAction: String
    ): CapturedShareRequest? {
      val normalizedAction = normalizeIntentAction(intentAction) ?: return null
      val intentType = intent.type
      val subject = intent.getStringExtra(Intent.EXTRA_SUBJECT)
      val extraTitle = intent.getStringExtra(Intent.EXTRA_TITLE)
      val clipLabel = intent.clipData?.description?.label?.toString()

      if (intentAction == Intent.ACTION_VIEW) {
        val uri = intent.data ?: return null
        val scheme = uri.scheme?.lowercase()
        if (scheme != "content" && scheme != "file") {
          return null
        }
        if (isPrivateAppSandboxUri(context, uri)) {
          return null
        }
        return CapturedShareRequest(
          action = normalizedAction,
          intentType = intentType,
          subject = subject,
          extraTitle = extraTitle,
          clipLabel = clipLabel,
          viewUri = uri,
          streamUris = emptyList(),
          extraText = null
        )
      }

      if (intentAction == Intent.ACTION_SEND) {
        val streamUri = getStreamUri(intent)
        if (streamUri != null) {
          if (isPrivateAppSandboxUri(context, streamUri)) {
            return null
          }
          return CapturedShareRequest(
            action = normalizedAction,
            intentType = intentType,
            subject = subject,
            extraTitle = extraTitle,
            clipLabel = clipLabel,
            viewUri = null,
            streamUris = listOf(streamUri),
            extraText = null
          )
        }
        val extraText = intent.getStringExtra(Intent.EXTRA_TEXT)
        if (!extraText.isNullOrBlank()) {
          return CapturedShareRequest(
            action = normalizedAction,
            intentType = intentType,
            subject = subject,
            extraTitle = extraTitle,
            clipLabel = clipLabel,
            viewUri = null,
            streamUris = emptyList(),
            extraText = extraText
          )
        }
        return null
      }

      if (intentAction == Intent.ACTION_SEND_MULTIPLE) {
        val uris = getStreamUriList(intent).filterNot { isPrivateAppSandboxUri(context, it) }
        if (uris.isEmpty()) return null
        return CapturedShareRequest(
          action = normalizedAction,
          intentType = intentType,
          subject = subject,
          extraTitle = extraTitle,
          clipLabel = clipLabel,
          viewUri = null,
          streamUris = uris,
          extraText = null
        )
      }

      return null
    }

    private fun emitOrEnqueueBatch(batch: MindBoxShareBatch): Boolean {
      val targetCtx: ReactApplicationContext = synchronized(lock) {
        val ctx = activeContext
        if (ctx != null && listenerCount > 0 && ctx.hasActiveReactInstance()) {
          ctx
        } else {
          if (pendingBatches.size >= MAX_PENDING_BATCHES) {
            return false
          }
          pendingBatches.addLast(batch)
          return true
        }
      }

      return try {
        targetCtx.emitDeviceEvent(EVENT_NAME, batch.toWritableMap())
        true
      } catch (_: Throwable) {
        try {
          targetCtx
            .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
            .emit(EVENT_NAME, batch.toWritableMap())
          true
        } catch (_: Throwable) {
          synchronized(lock) {
            if (pendingBatches.size >= MAX_PENDING_BATCHES) {
              false
            } else {
              pendingBatches.addLast(batch)
              true
            }
          }
        }
      }
    }

    private fun extractShareBatch(
      context: Context,
      req: CapturedShareRequest
    ): List<MindBoxShareItem> {
      if (req.action == "view") {
        val uri = req.viewUri ?: return emptyList()
        return listOf(
          copyUriToCache(
            context,
            uri,
            req.intentType,
            req.subject,
            req.extraTitle,
            req.clipLabel,
            req.action,
            MAX_BATCH_BYTES
          )
        )
      }

      if (req.action == "send") {
        val streamUri = req.streamUris.firstOrNull()
        if (streamUri != null) {
          return listOf(
            copyUriToCache(
              context,
              streamUri,
              req.intentType,
              req.subject,
              req.extraTitle,
              req.clipLabel,
              req.action,
              MAX_BATCH_BYTES
            )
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
                error = "File is too large to import (maximum 10 MB).",
                action = req.action,
                extraTitle = req.extraTitle,
                clipLabel = req.clipLabel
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
              sizeBytes = utf8Bytes,
              action = req.action,
              extraTitle = req.extraTitle,
              clipLabel = req.clipLabel
            )
          )
        }
        return emptyList()
      }

      if (req.action == "send_multiple") {
        var remainingBatchBytes = MAX_BATCH_BYTES
        val out = ArrayList<MindBoxShareItem>(req.streamUris.size)
        for (u in req.streamUris) {
          val item = copyUriToCache(
            context,
            u,
            req.intentType,
            req.subject,
            req.extraTitle,
            req.clipLabel,
            req.action,
            remainingBatchBytes
          )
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

    private fun isGenericMimeType(mime: String?): Boolean {
      val normalized = (mime ?: "").lowercase().substringBefore(';').trim()
      return normalized.isEmpty() ||
        normalized == "application/octet-stream" ||
        normalized == "*/*"
    }

    private fun resolveEffectiveMimeType(resolverMime: String?, intentMime: String?): String? {
      val cleanResolver = resolverMime?.trim()?.takeIf { it.isNotEmpty() }
      val cleanIntent = intentMime?.trim()?.takeIf { it.isNotEmpty() }
      if (cleanResolver != null && !isGenericMimeType(cleanResolver)) {
        return cleanResolver
      }
      if (cleanIntent != null && !isGenericMimeType(cleanIntent)) {
        return cleanIntent
      }
      return cleanResolver ?: cleanIntent
    }

    private fun extractFileExtension(name: String?): String {
      val clean = name?.trim() ?: return ""
      if (clean.isEmpty()) return ""
      val base = clean.substringAfterLast('/').substringAfterLast('\\\\').trim()
      val dotIdx = base.lastIndexOf('.')
      if (dotIdx <= 0 || dotIdx >= base.length - 1) return ""
      val ext = base.substring(dotIdx).lowercase()
      return if (KNOWN_ATTACHMENT_EXTENSIONS.contains(ext) || TEXT_EXTENSIONS.contains(ext)) ext else ""
    }

    private fun isTextShareItem(fileName: String?, mimeType: String?): Boolean {
      val cleanName = (fileName ?: "").trim()
      val base = cleanName.substringAfterLast('/').substringAfterLast('\\\\').trim()
      val dotIdx = base.lastIndexOf('.')
      val ext = if (dotIdx > 0 && dotIdx < base.length - 1) base.substring(dotIdx).lowercase() else ""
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
      extraTitle: String?,
      clipLabel: String?,
      action: String,
      remainingBatchBytes: Long
    ): MindBoxShareItem {
      val resolver = context.contentResolver
      val resolverMime = try {
        resolver.getType(uri)
      } catch (_: Throwable) {
        null
      }
      val resolvedMime = resolveEffectiveMimeType(resolverMime, intentMime)
      val displayName = resolveShareDisplayName(
        context,
        uri,
        resolvedMime,
        subject,
        extraTitle,
        clipLabel
      )

      if (isPrivateAppSandboxUri(context, uri)) {
        return MindBoxShareItem(
          uri = uri.toString(),
          cacheUri = null,
          fileName = displayName,
          mimeType = resolvedMime,
          content = null,
          subject = subject,
          sizeBytes = null,
          error = "Access to internal app storage is not permitted.",
          action = action,
          extraTitle = extraTitle,
          clipLabel = clipLabel
        )
      }

      if (remainingBatchBytes <= 0L) {
        return MindBoxShareItem(
          uri = uri.toString(),
          cacheUri = null,
          fileName = displayName,
          mimeType = resolvedMime,
          content = null,
          subject = subject,
          sizeBytes = null,
          error = "Shared batch exceeds maximum total size (150 MB).",
          action = action,
          extraTitle = extraTitle,
          clipLabel = clipLabel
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
            error = "Unable to open shared file stream.",
            action = action,
            extraTitle = extraTitle,
            clipLabel = clipLabel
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
            error = capError,
            action = action,
            extraTitle = extraTitle,
            clipLabel = clipLabel
          )
        }

        MindBoxShareItem(
          uri = uri.toString(),
          cacheUri = Uri.fromFile(outFile).toString(),
          fileName = displayName,
          mimeType = resolvedMime,
          content = null,
          subject = subject,
          sizeBytes = total,
          action = action,
          extraTitle = extraTitle,
          clipLabel = clipLabel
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
          error = t.message ?: "Unable to read shared file.",
          action = action,
          extraTitle = extraTitle,
          clipLabel = clipLabel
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

    private fun isOpaqueHashName(name: String?): Boolean {
      val clean = name?.trim() ?: return false
      if (clean.isEmpty()) return false
      val base = clean.substringAfterLast('/').substringAfterLast('\\\\').trim()
      if (base.isEmpty()) return false
      val dotIdx = base.lastIndexOf('.')
      val stem = if (dotIdx > 0) base.substring(0, dotIdx) else base
      return UUID_STEM_RE.matches(stem) ||
        HEX_HASH_STEM_RE.matches(stem) ||
        NUMERIC_ID_STEM_RE.matches(stem)
    }

    private fun usableFilenameCandidate(raw: String?): String? {
      val trimmed = raw?.trim() ?: return null
      if (trimmed.isEmpty()) return null
      if (trimmed.contains('\\n') || trimmed.contains('\\r')) return null
      if (trimmed.length > 180) return null
      val lower = trimmed.lowercase()
      if (
        trimmed.contains("://") ||
        lower.startsWith("http:") ||
        lower.startsWith("https:") ||
        lower.startsWith("www.")
      ) {
        return null
      }
      if (isOpaqueHashName(trimmed)) return null
      return trimmed
    }

    private fun queryUriMetadata(context: Context, uri: Uri): UriColumnMetadata {
      if (uri.scheme?.lowercase() != "content") {
        return UriColumnMetadata(displayName = uri.lastPathSegment)
      }
      return try {
        context.contentResolver.query(uri, null, null, null, null)?.use { cursor ->
          if (!cursor.moveToFirst()) return@use UriColumnMetadata()

          fun readCol(colName: String): String? {
            val idx = cursor.getColumnIndex(colName)
            if (idx < 0 || cursor.isNull(idx)) return null
            return try {
              cursor.getString(idx)?.trim()?.takeIf { it.isNotEmpty() }
            } catch (_: Throwable) {
              null
            }
          }

          val displayName = readCol(OpenableColumns.DISPLAY_NAME) ?: readCol("_display_name")
          val title = readCol("title")
          val dataPath = readCol("_data")
          val dataBasename = dataPath
            ?.substringAfterLast('/')
            ?.substringAfterLast('\\\\')
            ?.trim()
            ?.takeIf { it.isNotEmpty() }

          val sizeIdx = cursor.getColumnIndex(OpenableColumns.SIZE)
          val sizeBytes = if (sizeIdx >= 0 && !cursor.isNull(sizeIdx)) {
            try {
              cursor.getLong(sizeIdx).takeIf { it >= 0L }
            } catch (_: Throwable) {
              null
            }
          } else {
            null
          }

          UriColumnMetadata(
            displayName = displayName,
            title = title,
            dataBasename = dataBasename,
            sizeBytes = sizeBytes
          )
        } ?: UriColumnMetadata()
      } catch (_: Throwable) {
        UriColumnMetadata()
      }
    }

    private fun queryDisplayName(context: Context, uri: Uri): String? {
      val meta = queryUriMetadata(context, uri)
      return meta.displayName ?: meta.title ?: meta.dataBasename
    }

    private fun resolveShareDisplayName(
      context: Context,
      uri: Uri,
      resolvedMime: String?,
      subject: String?,
      extraTitle: String?,
      clipLabel: String?,
      preQueriedMeta: UriColumnMetadata? = null
    ): String {
      val meta = preQueriedMeta ?: queryUriMetadata(context, uri)

      // 1. Queried DISPLAY_NAME (or _data basename) if non-blank and NOT opaque hash
      val queriedName = meta.displayName?.trim()?.takeIf { it.isNotEmpty() }
      if (queriedName != null && !isOpaqueHashName(queriedName)) {
        return queriedName
      }
      val dataBasename = meta.dataBasename?.trim()?.takeIf { it.isNotEmpty() }
      if (dataBasename != null && !isOpaqueHashName(dataBasename)) {
        return dataBasename
      }

      val lastSeg = uri.lastPathSegment?.trim()?.takeIf { it.isNotEmpty() }
      val originalExt = extractFileExtension(queriedName)
        .ifEmpty { extractFileExtension(dataBasename) }
        .ifEmpty { extractFileExtension(lastSeg) }

      // 2. MediaStore / cursor "title" column, extraTitle, subject, clipLabel
      val titleCandidates = listOf(meta.title, extraTitle, subject, clipLabel)
      for (candidate in titleCandidates) {
        val usable = usableFilenameCandidate(candidate)
        if (usable != null) {
          return if (originalExt.isNotEmpty() && extractFileExtension(usable).isEmpty()) {
            "\${usable}\${originalExt}"
          } else {
            usable
          }
        }
      }

      // 3. URI query parameters (filename, name, file, title)
      for (param in listOf("filename", "name", "file", "title")) {
        val paramVal = try {
          uri.getQueryParameter(param)
        } catch (_: Throwable) {
          null
        }
        val usable = usableFilenameCandidate(paramVal)
        if (usable != null) {
          return if (originalExt.isNotEmpty() && extractFileExtension(usable).isEmpty()) {
            "\${usable}\${originalExt}"
          } else {
            usable
          }
        }
      }

      // 4. uri.lastPathSegment (if non-blank and NOT opaque hash)
      if (lastSeg != null && !isOpaqueHashName(lastSeg)) {
        return lastSeg
      }

      // 5. Fallback to queried DISPLAY_NAME or lastPathSegment (preserving extension for JS recovery)
      //    or "shared_file" + extension from resolvedMime
      if (queriedName != null) return queriedName
      if (lastSeg != null) return lastSeg

      val normalizedMime = (resolvedMime ?: "").lowercase().substringBefore(';').trim()
      val mimeExt = MIME_TO_EXTENSION[normalizedMime] ?: ""
      return "shared_file\$mimeExt"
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

  config = withAndroidManifest(config, (modConfig) => {
    const manifestRoot = modConfig.modResults.manifest;
    const mainApplication = AndroidConfig.Manifest.getMainApplicationOrThrow(
      modConfig.modResults,
    );
    mainApplication.$['android:allowBackup'] = 'false';

    // Ensure Android 11+ (API 30+) package visibility for WhatsApp, Telegram, Gmail,
    // Discord, and general ACTION_SEND text/file share targets.
    if (!Array.isArray(manifestRoot.queries)) {
      manifestRoot.queries = [{}];
    }
    const queriesBlock = manifestRoot.queries[0] || (manifestRoot.queries[0] = {});

    const desiredPackages = [
      'com.whatsapp',
      'com.whatsapp.w4b',
      'org.telegram.messenger',
      'org.telegram.messenger.web',
      'org.thunderdog.challegram',
      'com.google.android.gm',
      'com.discord',
    ];
    const existingPackages = Array.isArray(queriesBlock.package)
      ? queriesBlock.package
      : [];
    const seenPkg = new Set(
      existingPackages.map((p) => p?.$?.['android:name']).filter(Boolean),
    );
    for (const pkgName of desiredPackages) {
      if (!seenPkg.has(pkgName)) {
        seenPkg.add(pkgName);
        existingPackages.push({ $: { 'android:name': pkgName } });
      }
    }
    queriesBlock.package = existingPackages;

    const existingIntents = Array.isArray(queriesBlock.intent)
      ? queriesBlock.intent
      : [];
    const hasSendQuery = (mime) =>
      existingIntents.some(
        (item) =>
          item?.action?.[0]?.$?.['android:name'] === 'android.intent.action.SEND' &&
          item?.data?.[0]?.$?.['android:mimeType'] === mime,
      );
    for (const mime of ['text/plain', '*/*']) {
      if (!hasSendQuery(mime)) {
        existingIntents.push({
          action: [{ $: { 'android:name': 'android.intent.action.SEND' } }],
          data: [{ $: { 'android:mimeType': mime } }],
        });
      }
    }
    queriesBlock.intent = existingIntents;

    return modConfig;
  });

  return config;
};

module.exports = withMindBoxShareIntent;
