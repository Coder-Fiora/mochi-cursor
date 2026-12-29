import AppKit
import JavaScriptCore
import QuartzCore

struct Frame {
    let data: [Double]
    var index: Int { Painter.exactInt(data[4], in: 0...19) ?? 0 }
    var quiet: Bool { data[3] != 0 }
    var meow: Bool { data[2] != 0 }
    func draw(_ ctx: CGContext, size: Double, marker: Bool) {
        guard let bodyLen = Painter.exactInt(data[5], in: 0...(max(0, data.count - 6))) else { return }
        let end = 6 + bodyLen
        let scale = size / 96.0
        ctx.saveGState()
        ctx.translateBy(x: data[0], y: data[1])
        ctx.scaleBy(x: scale, y: scale)
        Painter.draw(data, 6, end, ctx)
        ctx.restoreGState()
        if end < data.count {
            ctx.saveGState()
            ctx.scaleBy(x: scale, y: scale)
            Painter.draw(data, end, data.count, ctx)
            ctx.restoreGState()
        }
        if marker {
            let r = min(4.0, max(2.7, size / 20))
            ctx.setShadow(offset: CGSize(width: 0, height: -0.5), blur: 2, color: NSColor.black.withAlphaComponent(0.44).cgColor)
            ctx.setFillColor(CGColor(gray: 1, alpha: 1))
            ctx.fillEllipse(in: CGRect(x: -r-1.4, y: -r-1.4, width: r*2+2.8, height: r*2+2.8))
            ctx.setShadow(offset: .zero, blur: 0, color: nil)
            ctx.setFillColor(CGColor(red: 0.98, green: 0.18, blue: 0.24, alpha: 1))
            ctx.fillEllipse(in: CGRect(x: -r, y: -r, width: 2*r, height: 2*r))
        }
    }
}

final class Painter {
    let js: JSContext
    private let frameFunction: JSValue
    private var error = false

    convenience init?() {
        guard let url = Bundle.main.url(forResource: "engine", withExtension: "js"),
              let script = try? String(contentsOf: url, encoding: .utf8) else {
            return nil
        }
        self.init(script: script)
    }

    init?(script: String) {
        guard let ctx = JSContext() else { return nil }
        var initFailed = false
        ctx.exceptionHandler = { _, e in
            initFailed = true
            NSLog("Mochi init error %@", e?.toString() ?? "unknown")
        }
        ctx.evaluateScript(script)
        guard !initFailed,
              let fn = ctx.objectForKeyedSubscript("nativeFrame"),
              !fn.isUndefined, !fn.isNull else {
            return nil
        }
        self.js = ctx
        self.frameFunction = fn
        ctx.exceptionHandler = { [weak self] _, e in
            self?.error = true
            NSLog("Mochi draw error %@", e?.toString() ?? "unknown")
        }
    }

    @inline(__always)
    static func exactInt(_ value: Double, in range: ClosedRange<Int>) -> Int? {
        guard value.isFinite, let n = Int(exactly: value), range.contains(n) else { return nil }
        return n
    }

    func trim() { JSGarbageCollect(js.jsGlobalContextRef) }
    func snapshot() -> String? { js.objectForKeyedSubscript("restState")?.call(withArguments: [])?.toString() }
    func restore(_ state: String) { error = false; js.objectForKeyedSubscript("restoreRest")?.call(withArguments: [state]) }
    func reset() { error = false; js.objectForKeyedSubscript("resetPlayer")?.call(withArguments: []) }
    func frame(_ args: [Any]) -> Frame? {
        return decode(frameFunction.call(withArguments: args))
    }
    func rest(_ t: Double, coat: Int) -> Frame? {
        return decode(js.objectForKeyedSubscript("restFrame")?.call(withArguments: [t, coat]))
    }

    static func validateStream(_ data: [Double], _ start: Int, _ end: Int) -> Bool {
        var i = start
        while i < end {
            guard end - i >= 4 else { return false }
            guard exactInt(data[i], in: 0...0xFFFFFF) != nil else { return false }
            guard data[i + 1] >= 0 && data[i + 1] <= 1 else { return false }
            guard data[i + 2] >= 0 else { return false }
            let remaining = end - (i + 4)
            guard remaining >= 1, let length = exactInt(data[i + 3], in: 1...remaining) else { return false }
            let stop = i + 4 + length
            i += 4
            while i < stop {
                guard let op = exactInt(data[i], in: 0...4) else { return false }
                i += 1
                switch op {
                case 3: break
                case 0, 1:
                    guard stop - i >= 2 else { return false }
                    i += 2
                case 2:
                    guard stop - i >= 6 else { return false }
                    i += 6
                case 4:
                    guard stop - i >= 4 else { return false }
                    i += 4
                default:
                    return false
                }
            }
            guard i == stop else { return false }
        }
        return i == end
    }

    static func validate(_ data: [Double]) -> Bool {
        guard data.count > 6, data.count < 50000 else { return false }
        for v in data where !v.isFinite { return false }
        guard exactInt(data[3], in: 0...2) != nil else { return false }
        guard exactInt(data[4], in: 0...19) != nil else { return false }
        guard let bodyLen = exactInt(data[5], in: 0...(data.count - 6)) else { return false }
        let end = 6 + bodyLen
        return validateStream(data, 6, end) && validateStream(data, end, data.count)
    }

    private func decode(_ input: JSValue?) -> Frame? {
        guard !error, let value = input, !value.isUndefined, !value.isNull else { return nil }
        return withExtendedLifetime(value) {
            var ex: JSValueRef? = nil
            let kind = JSValueGetTypedArrayType(js.jsGlobalContextRef, value.jsValueRef, &ex)
            guard ex == nil, kind == kJSTypedArrayTypeFloat64Array else { return nil }
            let count = JSObjectGetTypedArrayLength(js.jsGlobalContextRef, value.jsValueRef, &ex)
            guard ex == nil, count > 6, count < 50000,
                  let ptr = JSObjectGetTypedArrayBytesPtr(js.jsGlobalContextRef, value.jsValueRef, &ex),
                  ex == nil else { return nil }
            let data = Array(UnsafeBufferPointer(start: ptr.assumingMemoryBound(to: Double.self), count: count))
            guard Painter.validate(data) else { return nil }
            return Frame(data: data)
        }
    }

    static func draw(_ data: [Double], _ start: Int, _ end: Int, _ ctx: CGContext) {
        var i = start
        ctx.setLineCap(.round)
        ctx.setLineJoin(.round)
        while i + 4 <= end {
            guard let rgb = exactInt(data[i], in: 0...0xFFFFFF),
                  let segLen = exactInt(data[i + 3], in: 1...(end - (i + 4))) else { return }
            let alpha = data[i + 1], width = data[i + 2]
            let stop = i + 4 + segLen
            i += 4
            let red = CGFloat((rgb >> 16) & 255) / 255
            let green = CGFloat((rgb >> 8) & 255) / 255
            let blue = CGFloat(rgb & 255) / 255
            ctx.beginPath()
            while i < stop {
                guard let op = exactInt(data[i], in: 0...4) else { return }
                i += 1
                if op == 3 { ctx.closePath(); continue }
                guard i + 2 <= stop else { return }
                let p = CGPoint(x: data[i], y: data[i + 1])
                i += 2
                switch op {
                case 0: ctx.move(to: p)
                case 1: ctx.addLine(to: p)
                case 2:
                    guard i + 4 <= stop else { return }
                    ctx.addCurve(to: CGPoint(x: data[i + 2], y: data[i + 3]), control1: p, control2: CGPoint(x: data[i], y: data[i + 1]))
                    i += 4
                case 4:
                    guard i + 2 <= stop else { return }
                    let rx = data[i], ry = data[i + 1]
                    ctx.addEllipse(in: CGRect(x: p.x - rx, y: p.y - ry, width: rx * 2, height: ry * 2))
                    i += 2
                default: return
                }
            }
            if width > 0 {
                ctx.setLineWidth(width)
                ctx.setStrokeColor(red: red, green: green, blue: blue, alpha: alpha)
                ctx.strokePath()
            } else {
                ctx.setFillColor(red: red, green: green, blue: blue, alpha: alpha)
                ctx.fillPath()
            }
        }
    }
}

final class PetView: NSView {
    var sprite: Frame?
    var size = 68.0
    var marker = true
    var offset = CGPoint.zero
    private var restLayer: CALayer?
    var napping: Bool { restLayer != nil }
    // Render the repeating cycle once. Core Animation advances it while JS and
    // drawing stay idle. Bound the cache to about 1 MiB even at the biggest size.
    func beginRest(_ painter: Painter, coat: Int, power: Bool) -> Bool {
        guard let sprite = sprite else { return false }
        let side = ceil(size * 1.48)
        let pixels = min(132, Int(side * (window?.backingScaleFactor ?? 2)))
        let count = power ? 8 : 14
        var frames = [CGImage]()
        for i in 0..<count {
            guard let f = painter.rest(Double(i) / Double(count), coat: coat),
                  let c = CGContext(data: nil, width: pixels, height: pixels, bitsPerComponent: 8, bytesPerRow: pixels * 4, space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return false }
            let k = Double(pixels) / side
            c.translateBy(x: Double(pixels) / 2, y: Double(pixels) / 2)
            c.scaleBy(x: k, y: -k)
            f.draw(c, size: size, marker: false)
            guard let img = c.makeImage() else { return false }
            frames.append(img)
        }
        wantsLayer = true
        guard let layer = layer else { return false }
        let holder = CALayer(), body = CALayer()
        CATransaction.begin(); CATransaction.setDisableActions(true)
        holder.frame = bounds
        let origin = CGPoint(x: bounds.midX + offset.x, y: bounds.midY + offset.y)
        body.frame = CGRect(x: origin.x + sprite.data[0] - side / 2, y: origin.y + sprite.data[1] - side / 2, width: side, height: side)
        body.contents = frames[0]
        holder.addSublayer(body)
        if marker {
            let dot = CALayer(), r = min(4.0, max(2.7, size / 20)) + 1.4
            dot.frame = CGRect(x: origin.x - r, y: origin.y - r, width: r * 2, height: r * 2)
            dot.cornerRadius = r; dot.borderColor = NSColor.white.cgColor; dot.borderWidth = 1.4
            dot.backgroundColor = CGColor(red: 0.98, green: 0.18, blue: 0.24, alpha: 1)
            dot.shadowOpacity = 0.36; dot.shadowRadius = 1.5; dot.shadowOffset = .zero
            holder.addSublayer(dot)
        }
        let loop = CAKeyframeAnimation(keyPath: "contents")
        loop.values = frames; loop.duration = 3.6; loop.repeatCount = .infinity; loop.calculationMode = .discrete
        layer.addSublayer(holder); body.add(loop, forKey: "breath")
        restLayer = holder; needsDisplay = true
        CATransaction.commit()
        return true
    }
    func finishRest() {
        if let holder = restLayer { holder.removeFromSuperlayer(); restLayer = nil; needsDisplay = true }
    }
    override var isFlipped: Bool { true }
    override var isOpaque: Bool { false }
    override func draw(_ dirtyRect: NSRect) {
        guard let ctx = NSGraphicsContext.current?.cgContext else { return }
        ctx.clear(bounds)
        if napping { return }
        ctx.translateBy(x: bounds.midX + offset.x, y: bounds.midY + offset.y)
        sprite?.draw(ctx, size: size, marker: marker)
    }
}
