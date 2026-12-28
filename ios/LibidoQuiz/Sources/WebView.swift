import SwiftUI
import UIKit
import WebKit

private let pageLight = UIColor(red: 237 / 255, green: 241 / 255, blue: 247 / 255, alpha: 1)
private let pageDark = UIColor(red: 3 / 255, green: 6 / 255, blue: 12 / 255, alpha: 1)

struct ContentView: View {
    private var pageColor: UIColor {
        UIColor { trait in
            trait.userInterfaceStyle == .dark ? pageDark : pageLight
        }
    }

    var body: some View {
        WebView()
            .background(Color(uiColor: pageColor))
            .ignoresSafeArea()
    }
}

struct WebView: UIViewRepresentable {
    func makeCoordinator() -> Coordinator {
        Coordinator()
    }

    func makeUIView(context: Context) -> WKWebView {
        let configuration = WKWebViewConfiguration()
        configuration.allowsInlineMediaPlayback = true
        configuration.defaultWebpagePreferences.allowsContentJavaScript = true
        configuration.userContentController.addUserScript(WKUserScript(
            source: Self.bridgeScript,
            injectionTime: .atDocumentStart,
            forMainFrameOnly: true
        ))
        configuration.userContentController.add(context.coordinator, name: "libido")
        configuration.setURLSchemeHandler(context.coordinator, forURLScheme: "libidoapp")

        let webView = WKWebView(frame: .zero, configuration: configuration)
        webView.isOpaque = false
        webView.backgroundColor = .clear
        webView.scrollView.backgroundColor = .clear
        webView.scrollView.contentInsetAdjustmentBehavior = .never
        webView.scrollView.showsVerticalScrollIndicator = false
        webView.allowsBackForwardNavigationGestures = false
        webView.load(URLRequest(url: URL(string: "libidoapp://app/index.html")!))
        return webView
    }

    func updateUIView(_ webView: WKWebView, context: Context) {}

    /// 页面里导出进度、错题本、打卡图时，会造一个 blob 链接再点一下下载。
    /// WKWebView 不认这种下载，这里把它接住，交给原生存文件、弹分享。
    private static let bridgeScript = """
    (function () {
      if (window.__libidoNativeHooked) return;
      window.__libidoNativeHooked = true;
      window.LibidoNative = {
        saveFile: function (name, mime, base64) {
          window.webkit.messageHandlers.libido.postMessage({
            name: name || '',
            mime: mime || 'application/octet-stream',
            data: base64 || ''
          });
        }
      };
      var orig = HTMLAnchorElement.prototype.click;
      HTMLAnchorElement.prototype.click = function () {
        try {
          if (this.download && this.href && this.href.indexOf('blob:') === 0 && window.LibidoNative) {
            var a = this;
            fetch(a.href).then(function (r) { return r.blob(); }).then(function (b) {
              var rd = new FileReader();
              rd.onload = function () {
                var s = String(rd.result), i = s.indexOf(',');
                window.LibidoNative.saveFile(a.download, b.type || 'application/octet-stream', s.slice(i + 1));
              };
              rd.readAsDataURL(b);
            }).catch(function () { orig.call(a); });
            return;
          }
        } catch (e) {}
        return orig.call(this);
      };
    })();
    """

    final class Coordinator: NSObject, WKScriptMessageHandler, WKURLSchemeHandler {
        private var isPresenting = false

        // MARK: 本地单文件页面（libidoapp://app/index.html）

        func webView(_ webView: WKWebView, start urlSchemeTask: WKURLSchemeTask) {
            guard let url = urlSchemeTask.request.url else {
                urlSchemeTask.didFailWithError(NSError(domain: "LibidoQuiz", code: -1))
                return
            }
            let path = (url.path == "" || url.path == "/") ? "index.html" : url.path
            guard path == "/index.html",
                  let fileURL = Bundle.main.url(forResource: "index", withExtension: "html", subdirectory: "www"),
                  let data = try? Data(contentsOf: fileURL) else {
                urlSchemeTask.didFailWithError(NSError(domain: "LibidoQuiz", code: 404))
                return
            }
            let response = URLResponse(
                url: url,
                mimeType: "text/html",
                expectedContentLength: data.count,
                textEncodingName: "utf-8"
            )
            urlSchemeTask.didReceive(response)
            urlSchemeTask.didReceive(data)
            urlSchemeTask.didFinish()
        }

        func webView(_ webView: WKWebView, stop urlSchemeTask: WKURLSchemeTask) {}

        // MARK: 页面导出的文件

        func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
            guard message.name == "libido",
                  let body = message.body as? [String: Any],
                  let encoded = body["data"] as? String,
                  let data = Data(base64Encoded: encoded) else { return }
            let rawName = (body["name"] as? String)?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
            let name = rawName.isEmpty ? "利比多题目斩-导出.json" : (rawName as NSString).lastPathComponent
            DispatchQueue.main.async { [weak self] in
                self?.saveAndShare(data: data, name: name)
            }
        }

        private func saveAndShare(data: Data, name: String) {
            let fm = FileManager.default
            guard let docs = fm.urls(for: .documentDirectory, in: .userDomainMask).first else { return }
            let folder = docs.appendingPathComponent("Exports", isDirectory: true)
            try? fm.createDirectory(at: folder, withIntermediateDirectories: true)
            var target = folder.appendingPathComponent(name)
            if fm.fileExists(atPath: target.path) {
                let stem = target.deletingPathExtension().lastPathComponent
                let ext = target.pathExtension
                let stamp = Int(Date().timeIntervalSince1970)
                target = folder.appendingPathComponent(ext.isEmpty ? "\(stem)-\(stamp)" : "\(stem)-\(stamp).\(ext)")
            }
            do {
                try data.write(to: target, options: .atomic)
            } catch {
                return
            }
            guard !isPresenting, let presenter = topViewController() else { return }
            isPresenting = true
            let sheet = UIActivityViewController(activityItems: [target], applicationActivities: nil)
            if let pop = sheet.popoverPresentationController {
                pop.sourceView = presenter.view
                pop.sourceRect = CGRect(
                    x: presenter.view.bounds.midX,
                    y: presenter.view.bounds.midY,
                    width: 0,
                    height: 0
                )
                pop.permittedArrowDirections = []
            }
            sheet.completionWithItemsHandler = { [weak self] _, _, _, _ in
                self?.isPresenting = false
            }
            presenter.present(sheet, animated: true)
        }

        private func topViewController() -> UIViewController? {
            let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
            let windows = scenes.flatMap { $0.windows }
            var top = (windows.first(where: { $0.isKeyWindow }) ?? windows.first)?.rootViewController
            while let presented = top?.presentedViewController {
                top = presented
            }
            return top
        }
    }
}
