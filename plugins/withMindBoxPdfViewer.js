const fs = require('fs');
const path = require('path');
const { withDangerousMod, withMainApplication } = require('@expo/config-plugins');

function buildPdfModuleKotlin(pkg) {
  return `package ${pkg}

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.pdf.PdfRenderer
import android.net.Uri
import android.os.ParcelFileDescriptor
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import java.io.File
import java.io.FileOutputStream
import java.security.MessageDigest
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import kotlin.math.sqrt

class MindBoxPdfRendererModule(
  private val reactCtx: ReactApplicationContext
) : ReactContextBaseJavaModule(reactCtx) {

  override fun getName(): String = "MindBoxPdfRenderer"

  companion object {
    private const val MAX_PIXELS = 4_500_000L
    private val pdfExecutor: ExecutorService = Executors.newFixedThreadPool(2)
    private val pageCountCache = ConcurrentHashMap<String, Int>()
    private val pageLocks = ConcurrentHashMap<String, Any>()

    private fun getPageLock(lockKey: String): Any {
      val existing = pageLocks[lockKey]
      if (existing != null) return existing
      val created = Any()
      return pageLocks.putIfAbsent(lockKey, created) ?: created
    }
  }

  private fun openLocalFileDescriptor(uriString: String): ParcelFileDescriptor {
    val uri = Uri.parse(uriString)
    val path = uri.path ?: throw IllegalArgumentException("Invalid PDF path")
    val file = File(path)
    if (!file.exists()) {
      throw IllegalArgumentException("PDF file does not exist")
    }
    return ParcelFileDescriptor.open(file, ParcelFileDescriptor.MODE_READ_ONLY)
  }

  private fun sha1Short(input: String): String {
    val digest = MessageDigest.getInstance("SHA-1").digest(input.toByteArray(Charsets.UTF_8))
    return digest.take(8).joinToString("") { "%02x".format(it) }
  }

  @ReactMethod
  fun getPageCount(uriString: String, promise: Promise) {
    pdfExecutor.execute {
      try {
        val cachedCount = pageCountCache[uriString]
        if (cachedCount != null) {
          promise.resolve(cachedCount)
          return@execute
        }
        openLocalFileDescriptor(uriString).use { pfd ->
          PdfRenderer(pfd).use { renderer ->
            val count = renderer.pageCount
            pageCountCache[uriString] = count
            promise.resolve(count)
          }
        }
      } catch (t: Throwable) {
        promise.reject("PDF_COUNT_ERROR", t.message ?: "Unable to open PDF", t)
      }
    }
  }

  @ReactMethod
  fun renderPage(uriString: String, pageIndex: Int, targetWidth: Int, promise: Promise) {
    pdfExecutor.execute {
      try {
        val cacheDir = File(reactCtx.cacheDir, "mindbox-pdf-pages")
        if (!cacheDir.exists()) cacheDir.mkdirs()

        val safeWidth = targetWidth.coerceIn(320, 2200)
        val key = sha1Short(uriString)
        val cacheName = "\${key}_p\${pageIndex}_w\${safeWidth}.png"
        val outFile = File(cacheDir, cacheName)
        val lock = getPageLock("\${key}_p\${pageIndex}_w\${safeWidth}")

        synchronized(lock) {
          if (outFile.exists() && outFile.length() > 0L) {
            val boundsOpts = BitmapFactory.Options().apply {
              inJustDecodeBounds = true
            }
            BitmapFactory.decodeFile(outFile.absolutePath, boundsOpts)
            if (boundsOpts.outWidth > 0 && boundsOpts.outHeight > 0) {
              var count = pageCountCache[uriString]
              if (count == null) {
                openLocalFileDescriptor(uriString).use { pfd ->
                  PdfRenderer(pfd).use { renderer ->
                    count = renderer.pageCount
                    pageCountCache[uriString] = count!!
                  }
                }
              }
              val resolvedCount = count!!
              if (pageIndex < 0 || pageIndex >= resolvedCount) {
                promise.reject("PDF_PAGE_RANGE", "Page index out of bounds")
                return@execute
              }
              val res = Arguments.createMap()
              res.putString("uri", Uri.fromFile(outFile).toString())
              res.putInt("width", boundsOpts.outWidth)
              res.putInt("height", boundsOpts.outHeight)
              res.putInt("pageCount", resolvedCount)
              promise.resolve(res)
              return@execute
            }
          }

          openLocalFileDescriptor(uriString).use { pfd ->
            PdfRenderer(pfd).use { renderer ->
              val count = renderer.pageCount
              pageCountCache[uriString] = count
              if (pageIndex < 0 || pageIndex >= count) {
                promise.reject("PDF_PAGE_RANGE", "Page index out of bounds")
                return@execute
              }
              renderer.openPage(pageIndex).use { page ->
                val aspect = page.height.toDouble() / page.width.coerceAtLeast(1).toDouble()
                val rawHeight = (safeWidth * aspect).toInt().coerceAtLeast(1)
                var renderWidth = safeWidth
                var renderHeight = rawHeight
                val totalPixels = renderWidth.toLong() * renderHeight.toLong()
                if (totalPixels > MAX_PIXELS) {
                  val scale = sqrt(MAX_PIXELS.toDouble() / totalPixels.toDouble())
                  renderWidth = (renderWidth * scale).toInt().coerceAtLeast(1)
                  renderHeight = (renderHeight * scale).toInt().coerceAtLeast(1)
                  while (renderWidth.toLong() * renderHeight.toLong() > MAX_PIXELS && renderHeight > 1) {
                    renderHeight--
                  }
                }

                val tmpFile = File(cacheDir, "\${cacheName}.tmp")
                val bitmap = Bitmap.createBitmap(renderWidth, renderHeight, Bitmap.Config.ARGB_8888)
                try {
                  val canvas = Canvas(bitmap)
                  canvas.drawColor(Color.WHITE)
                  page.render(bitmap, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY)
                  var encoded = false
                  FileOutputStream(tmpFile).use { fos ->
                    encoded = bitmap.compress(Bitmap.CompressFormat.PNG, 92, fos)
                    fos.flush()
                  }
                  if (!encoded) {
                    throw IllegalStateException("Failed to encode PDF page")
                  }
                  if (outFile.exists()) {
                    outFile.delete()
                  }
                  if (!tmpFile.renameTo(outFile)) {
                    throw IllegalStateException("Failed to save cached PDF page")
                  }
                } catch (t: Throwable) {
                  tmpFile.delete()
                  throw t
                } finally {
                  bitmap.recycle()
                }

                val res = Arguments.createMap()
                res.putString("uri", Uri.fromFile(outFile).toString())
                res.putInt("width", renderWidth)
                res.putInt("height", renderHeight)
                res.putInt("pageCount", count)
                promise.resolve(res)
              }
            }
          }
        }
      } catch (t: Throwable) {
        promise.reject("PDF_RENDER_ERROR", t.message ?: "Unable to render PDF page", t)
      }
    }
  }
}
`;
}

function buildPdfPackageKotlin(pkg) {
  return `package ${pkg}

import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.uimanager.ViewManager

class MindBoxPdfRendererPackage : ReactPackage {
  override fun createNativeModules(reactContext: ReactApplicationContext): List<NativeModule> {
    return listOf(MindBoxPdfRendererModule(reactContext))
  }

  override fun createViewManagers(reactContext: ReactApplicationContext): List<ViewManager<*, *>> {
    return emptyList()
  }
}
`;
}

const withMindBoxPdfViewer = (config) => {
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
        path.join(targetDir, 'MindBoxPdfRendererModule.kt'),
        buildPdfModuleKotlin(pkg),
        'utf8',
      );
      fs.writeFileSync(
        path.join(targetDir, 'MindBoxPdfRendererPackage.kt'),
        buildPdfPackageKotlin(pkg),
        'utf8',
      );
      return modConfig;
    },
  ]);

  config = withMainApplication(config, (modConfig) => {
    let contents = modConfig.modResults.contents;
    if (!contents.includes('MindBoxPdfRendererPackage()')) {
      contents = contents.replace(
        /(PackageList\(this\)\.packages\.apply\s*\{)/,
        '$1\n              add(MindBoxPdfRendererPackage())',
      );
    }
    modConfig.modResults.contents = contents;
    return modConfig;
  });

  return config;
};

module.exports = withMindBoxPdfViewer;
