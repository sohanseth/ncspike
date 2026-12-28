//
//  MainViewController.swift
//  NeuralConnexions: the app's web view, with the app's own native plugins registered.
//
//  Capacitor 8 finds plugins that come from npm packages by itself, but not the ones written inside the app:
//  each must be registered here, and its file must be in the App target. The scene delegate (AppDelegate.swift)
//  makes this the window's root.
//
//  The app's screens come from the website (capacitor.config.ts, server.url), so with no connection the web view
//  would stay blank. When the page hasn't loaded, this shows "You're offline" with Try again, and tries again by
//  itself when the connection comes back. Once the page has loaded, it stays usable offline.
//
//  NCImageSafetyVision (the image check) isn't registered yet: its file has never been in the App target or
//  built, and the MVP doesn't need it. It keeps using its in-app fallback until it's checked.
//

import Capacitor
import Network
import UIKit
import WebKit

class MainViewController: CAPBridgeViewController {
    private let monitor = NWPathMonitor()
    private var loading: NSKeyValueObservation?
    private let offline = OfflineView()

    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(FoundItemsPlugin())
        bridge?.registerPluginInstance(LetterTextPlugin())
        bridge?.registerPluginInstance(SharedInboxPlugin())
        bridge?.registerPluginInstance(OnDeviceLLMPlugin())
        bridge?.registerPluginInstance(HeadsUpPlugin())
        bridge?.registerPluginInstance(FamilyCalendarPlugin())
        bridge?.registerPluginInstance(TodayDevicePlugin())
        watchConnection()
    }

    deinit {
        monitor.cancel()
    }

    private func watchConnection() {
        offline.onRetry = { [weak self] in self?.tryAgain() }
        monitor.pathUpdateHandler = { [weak self] path in
            DispatchQueue.main.async {
                guard let self = self else { return }
                if path.status == .satisfied {
                    if self.offline.superview != nil { self.tryAgain() }
                } else {
                    self.checkPage()
                }
            }
        }
        monitor.start(queue: DispatchQueue(label: "nc.connection"))
        loading = webView?.observe(\.isLoading, options: [.new]) { [weak self] web, _ in
            guard !web.isLoading else { return }
            DispatchQueue.main.async { self?.checkPage() }
        }
    }

    /// Shows the offline screen when nothing of the app's page is there.
    private func checkPage() {
        guard let web = webView, !web.isLoading else { return }
        if web.url == nil {
            showOffline()
            return
        }
        web.evaluateJavaScript("document.body ? document.body.childElementCount : 0") { [weak self] result, _ in
            let count = (result as? NSNumber)?.intValue ?? 0
            if count == 0 { self?.showOffline() } else { self?.hideOffline() }
        }
    }

    private func tryAgain() {
        hideOffline()
        guard let web = webView else { return }
        if web.url == nil, let start = bridge?.config.appStartServerURL {
            web.load(URLRequest(url: start))
        } else {
            web.reload()
        }
    }

    private func showOffline() {
        guard offline.superview == nil else { return }
        offline.frame = view.bounds
        offline.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        view.addSubview(offline)
    }

    private func hideOffline() {
        offline.removeFromSuperview()
    }
}

/// "You're offline", in the app's colours (styles.css: the meadow background, the lime button, dark green ink).
final class OfflineView: UIView {
    var onRetry: (() -> Void)?

    private static let ink = UIColor(red: 0.09, green: 0.20, blue: 0.13, alpha: 1)

    override init(frame: CGRect) {
        super.init(frame: frame)
        backgroundColor = UIColor(red: 0.945, green: 0.973, blue: 0.949, alpha: 1)

        let title = UILabel()
        title.text = "You're offline"
        title.font = .systemFont(ofSize: 26, weight: .semibold)
        title.textColor = Self.ink
        title.textAlignment = .center

        let body = UILabel()
        body.text = "NeuralConnexions needs a connection to open. Your week is still saved on this phone."
        body.font = .preferredFont(forTextStyle: .body)
        body.adjustsFontForContentSizeCategory = true
        body.textColor = Self.ink.withAlphaComponent(0.75)
        body.textAlignment = .center
        body.numberOfLines = 0

        var look = UIButton.Configuration.filled()
        look.title = "Try again"
        look.baseBackgroundColor = UIColor(red: 0.78, green: 0.93, blue: 0.29, alpha: 1)
        look.baseForegroundColor = Self.ink
        look.cornerStyle = .large
        let button = UIButton(configuration: look, primaryAction: UIAction { [weak self] _ in self?.onRetry?() })

        let stack = UIStackView(arrangedSubviews: [title, body, button])
        stack.axis = .vertical
        stack.spacing = 16
        stack.alignment = .fill
        stack.translatesAutoresizingMaskIntoConstraints = false
        addSubview(stack)
        NSLayoutConstraint.activate([
            stack.centerYAnchor.constraint(equalTo: safeAreaLayoutGuide.centerYAnchor),
            stack.leadingAnchor.constraint(equalTo: safeAreaLayoutGuide.leadingAnchor, constant: 32),
            stack.trailingAnchor.constraint(equalTo: safeAreaLayoutGuide.trailingAnchor, constant: -32),
            button.heightAnchor.constraint(greaterThanOrEqualToConstant: 50),
        ])
    }

    required init?(coder: NSCoder) {
        fatalError("init(coder:) has not been implemented")
    }
}
