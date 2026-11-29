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
import com.facebook.react.bridge.WritableMap
import com.facebook.react.modules.core.DeviceEventManagerModule
import java.io.ByteArrayOutputStream

data class MindBoxShareData(
  val uri: String?,
  val fileName: String?,
  val mimeType: String?,
  val content: String?,
  val subject: String?,
  val error: String? = null
) {
  fun toWritableMap(): WritableMap {
    val map = Arguments.createMap()
    if (uri != null) map.putString("uri", uri) else map.putNull("uri")
    if (fileName != null) map.putString("fileName", fileName) else map.putNull("fileName")
    if (mimeType != null) map.putString("mimeType", mimeType) else map.putNull("mimeType")
    if (content != null) map.putString("content", content) else map.putNull("content")
    if (subject != null) map.putString("subject", subject) else map.putNull("subject")
    if (error != null) map.putString("error", error)
    return map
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
    val data = synchronized(lock) {
      val current = pendingShare
      pendingShare = null
      current
    }
    promise.resolve(data?.toWritableMap())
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
    private const val MAX_BYTES = 10 * 1024 * 1024

    private val lock = Any()

    @Volatile
    private var pendingShare: MindBoxShareData? = null

    @Volatile
    private var activeContext: ReactApplicationContext? = null

    @Volatile
    private var listenerCount: Int = 0

    fun handleIntent(activity: Activity, intent: Intent?) {
      if (intent == null) return
      if (intent.getBooleanExtra(EXTRA_HANDLED, false)) return

      val action = intent.action ?: return
      if (action != Intent.ACTION_SEND && action != Intent.ACTION_VIEW) return

      val extracted = extractShareData(activity, intent, action) ?: return

      // Mark as handled and clear file URI data so expo-router does not treat content:// as an internal route.
      intent.putExtra(EXTRA_HANDLED, true)
      if (action == Intent.ACTION_VIEW) {
        intent.data = null
      }

      val ctx = activeContext
      if (ctx != null && listenerCount > 0 && (ctx.hasActiveReactInstance() || ctx.isBridgeless)) {
        try {
          ctx
            .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
            .emit(EVENT_NAME, extracted.toWritableMap())
          return
        } catch (_: Throwable) {
          // Fall back to pending buffer if JS bridge is not ready yet.
        }
      }

      synchronized(lock) {
        pendingShare = extracted
      }
    }

    private fun extractShareData(
      activity: Activity,
      intent: Intent,
      action: String
    ): MindBoxShareData? {
      if (action == Intent.ACTION_VIEW) {
        val uri = intent.data ?: return null
        val scheme = uri.scheme?.lowercase()
        if (scheme != "content" && scheme != "file") {
          return null
        }
        return readUriPayload(activity, uri, intent.type, intent.getStringExtra(Intent.EXTRA_SUBJECT))
      }

      if (action == Intent.ACTION_SEND) {
        val streamUri = getStreamUri(intent)
        val subject = intent.getStringExtra(Intent.EXTRA_SUBJECT)
        if (streamUri != null) {
          return readUriPayload(activity, streamUri, intent.type, subject)
        }
        val extraText = intent.getStringExtra(Intent.EXTRA_TEXT)
        if (!extraText.isNullOrBlank()) {
          return MindBoxShareData(
            uri = null,
            fileName = null,
            mimeType = intent.type ?: "text/plain",
            content = extraText,
            subject = subject
          )
        }
      }

      return null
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

    private fun readUriPayload(
      activity: Activity,
      uri: Uri,
      intentMime: String?,
      subject: String?
    ): MindBoxShareData {
      val resolver = activity.contentResolver
      val displayName = queryDisplayName(activity, uri) ?: uri.lastPathSegment
      val resolvedMime = intentMime ?: resolver.getType(uri)

      return try {
        val stream = resolver.openInputStream(uri)
          ?: return MindBoxShareData(
            uri = uri.toString(),
            fileName = displayName,
            mimeType = resolvedMime,
            content = null,
            subject = subject
          )

        stream.use { input ->
          val buffer = ByteArray(16 * 1024)
          val output = ByteArrayOutputStream()
          var total = 0
          while (true) {
            val read = input.read(buffer)
            if (read == -1) break
            total += read
            if (total > MAX_BYTES) {
              return MindBoxShareData(
                uri = uri.toString(),
                fileName = displayName,
                mimeType = resolvedMime,
                content = null,
                subject = subject,
                error = "File is too large to import (maximum 10 MB)."
              )
            }
            output.write(buffer, 0, read)
          }
          val text = output.toByteArray().toString(Charsets.UTF_8)
          MindBoxShareData(
            uri = uri.toString(),
            fileName = displayName,
            mimeType = resolvedMime,
            content = text,
            subject = subject
          )
        }
      } catch (_: Throwable) {
        MindBoxShareData(
          uri = uri.toString(),
          fileName = displayName,
          mimeType = resolvedMime,
          content = null,
          subject = subject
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
