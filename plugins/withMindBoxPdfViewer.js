const fs = require('fs');
const path = require('path');
const { withDangerousMod, withMainApplication } = require('@expo/config-plugins');

function buildPdfModuleKotlin(pkg) {
  return `package ${pkg}

import android.graphics.Bitmap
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

class MindBoxPdfRendererModule(
  private val reactCtx: ReactApplicationContext
) : ReactContextBaseJavaModule(reactCtx) {

  override fun getName(): String = "MindBoxPdfRenderer"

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
    Thread {
      try {
        openLocalFileDescriptor(uriString).use { pfd ->
          PdfRenderer(pfd).use { renderer ->
            promise.resolve(renderer.pageCount)
          }
        }
      } catch (t: Throwable) {
        promise.reject("PDF_COUNT_ERROR", t.message ?: "Unable to open PDF", t)
      }
    }.start()
  }

  @ReactMethod
  fun renderPage(uriString: String, pageIndex: Int, targetWidth: Int, promise: Promise) {
    Thread {
      try {
        val cacheDir = File(reactCtx.cacheDir, "mindbox-pdf-pages")
        if (!cacheDir.exists()) cacheDir.mkdirs()

        val key = sha1Short(uriString)
        val outFile = File(cacheDir, "\${key}_p\${pageIndex}_w\${targetWidth}.png")

        openLocalFileDescriptor(uriString).use { pfd ->
          PdfRenderer(pfd).use { renderer ->
            if (pageIndex < 0 || pageIndex >= renderer.pageCount) {
              promise.reject("PDF_PAGE_RANGE", "Page index out of bounds")
              return@Thread
            }
            renderer.openPage(pageIndex).use { page ->
              val safeWidth = targetWidth.coerceIn(320, 2200)
              val aspect = page.height.toDouble() / page.width.coerceAtLeast(1).toDouble()
              val targetHeight = (safeWidth * aspect).toInt().coerceAtLeast(1)

              if (!outFile.exists() || outFile.length() == 0L) {
                val bitmap = Bitmap.createBitmap(safeWidth, targetHeight, Bitmap.Config.ARGB_8888)
                try {
                  val canvas = Canvas(bitmap)
                  canvas.drawColor(Color.WHITE)
                  page.render(bitmap, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY)
                  FileOutputStream(outFile).use { fos ->
                    bitmap.compress(Bitmap.CompressFormat.PNG, 92, fos)
                  }
                } finally {
                  bitmap.recycle()
                }
              }

              val res = Arguments.createMap()
              res.putString("uri", Uri.fromFile(outFile).toString())
              res.putInt("width", safeWidth)
              res.putInt("height", targetHeight)
              res.putInt("pageCount", renderer.pageCount)
              promise.resolve(res)
            }
          }
        }
      } catch (t: Throwable) {
        promise.reject("PDF_RENDER_ERROR", t.message ?: "Unable to render PDF page", t)
      }
    }.start()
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
