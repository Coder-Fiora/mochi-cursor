import AppKit
import JavaScriptCore
import QuartzCore

struct Frame {
    let data: [Double]
    var index: Int { Painter.exactInt(data[4], in: 0...19) ?? 0 }
    var quiet: Bool { data[3] != 0 }
    var cue: VoiceCue? { Int(exactly: data[2]).flatMap(VoiceCue.init(rawValue:)) }
    func draw(_ ctx: CGContext, size: Double, marker: Bool) {
        guard let bodyLen = Painter.exactInt(data[5], in: 0...(max(0, data.count - 6))) else { return }
        let end = 6 + bodyLen
        let scale = size / 96.0
        // Keep the cursor marker above the paws and the yarn behind them.
        if end < data.count {
            ctx.saveGState()
            ctx.scaleBy(x: scale, y: scale)
            Painter.draw(data, end, data.count, ctx)
            ctx.restoreGState()
        }
        ctx.saveGState()
        ctx.translateBy(x: data[0], y: data[1])
        ctx.scaleBy(x: scale, y: scale)
        Painter.draw(data, 6, end, ctx)
        ctx.restoreGState()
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

    // Mark just the four paw fills on a copy. Count surviving solid pixels
    // after drawing the real legs, belly, tail, yarn and cursor in layer order.
    private func visiblePaws(_ held: Frame) -> [Bool] {
        var data = held.data
        var i = 6, feet = 0
        while i < 6 + Int(data[5]) {
            if data[i] != 0xfffdf7 && data[i+2] == 0 && data[i+3] == 5 && data[i+4] == 4 && data[i+7] == 6.35 {
                feet += 1
                data[i] = Double(0x00ff00 + feet * 32)
            }
            i += 4 + Int(data[i+3])
        }
        precondition(feet == 4)
        let canvas = CGContext(data: nil, width: 224, height: 224, bitsPerComponent: 8,
            bytesPerRow: 224*4, space: CGColorSpaceCreateDeviceRGB(),
            bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue | CGBitmapInfo.byteOrder32Big.rawValue)!
        canvas.translateBy(x:112,y:112)
        Frame(data:data).draw(canvas,size:96,marker:true)
        var counts = [0,0,0,0]
        let pixels = canvas.data!.assumingMemoryBound(to: UInt8.self)
        for p in stride(from:0,to:224*224*4,by:4) where pixels[p]==0 && pixels[p+1]==255 {
            let tag = Int(pixels[p+2])
            if tag >= 32 && tag <= 128 && tag % 32 == 0 { counts[tag/32-1] += 1 }
        }
        // A 6.35 x 5.35 ellipse covers ~107 pixels at this scale.
        return counts.map { $0 >= 27 }
    }

    func verifyInteractions() {
        var least = 90, leastSwing = 90, leastCorner = 90
        for coat in [0,8,9,10,11,12,13] {
            for side in [-1.0,1.0] {
                reset()
                func sample(_ time: Double, _ x: Double, _ mask: Int) -> Frame {
                    frame([time,x*side,100,mask,0,0,false,25,96,coat,400,400,400,400,-1,true,[0,0,0,0,100,100,1]])!
                }
                // Establish the heading before pressing. Both profiles must pass.
                for j in 0..<15 { _ = sample(Double(j)/30,Double(j)*8,0) }
                _ = sample(0.5,120,1)
                precondition(sample(0.55,144,1).cue == .lift)
                var visible = [0,0,0,0]
                for j in 1...105 {
                    let held = sample(0.55 + Double(j)/30,144,1)
                    precondition(held.index == 13 && !held.quiet && held.cue == nil)
                    if j <= 15 { continue }
                    for (i,shows) in visiblePaws(held).enumerated() where shows { visible[i]+=1 }
                }
                least = min(least,visible.min()!)
                let release = sample(4.1,144,0)
                precondition(release.cue == nil && release.index != 13)
                precondition(sample(4.26,144,0).cue == .land)
                precondition(sample(4.35,144,0).cue == nil)
                // Fast horizontal and vertical reversals at minimum follow distance.
                var swinging = [0,0,0,0]
                _ = sample(5,144,1)
                for j in 1...105 {
                    let t = Double(j)/30
                    let phase = sin(4 * Double.pi * t)
                    let tossed = frame([5+t,side*(144+135*phase),100+80*phase,1,0,0,false,25,96,coat,
                                        400,400,400,400,-1,true,[0,0,0,0,100,50,1]])!
                    precondition(tossed.index == 13 && !tossed.quiet)
                    if j <= 15 { continue }
                    for (i,shows) in visiblePaws(tossed).enumerated() where shows { swinging[i]+=1 }
                }
                leastSwing = min(leastSwing,swinging.min()!)
            }
            if coat >= 8 {
                reset()
                var cues = [VoiceCue]()
                // Sample a full held revolution in JavaScriptCore. The pet
                // has to finish the landing before it can start its spin.
                for j in 0...54 {
                    let angle = Double(min(j,30)) * Double.pi / 15
                    let x = 400 + 110*cos(angle), y = 320 + 110*sin(angle)
                    let args: [Any] = [Double(j)/30,x,y,j<=30 ? 1:0,0,0,false,25,96,coat,
                                       x,y,800-x,640-y,-1,true,[0,0,0,0,100,100,1]]
                    let f = frame(args)!
                    if let cue = f.cue { cues.append(cue) }
                    if (1...30).contains(j) { precondition(f.index == 13 && f.data.count > 6+Int(f.data[5])) }
                    if (31...45).contains(j) { precondition(f.index == 0) }
                    if j >= 46 { precondition(f.index == 11) }
                }
                precondition(cues == [.lift,.land])
                // Check the top-left and bottom-right with opposing headings.
                for side in [-1.0,1.0] {
                    reset()
                    let x = side < 0 ? 0.0 : 800.0
                    let y = side < 0 ? 0.0 : 640.0
                    _ = frame([0,400,320,1,0,0,false,25,96,coat,400,320,400,320,-1,true])!
                    var counts = [0,0,0,0]
                    for j in 1...105 {
                        let args: [Any] = [Double(j)/30,x,y,1,0,0,false,25,96,coat,
                                           x,y,800-x,640-y,-1,true,[0,0,0,0,100,160,1]]
                        let f = frame(args)!
                        precondition(f.data[0]*side <= -48 && f.data[1]*side <= -45)
                        if j <= 15 { continue }
                        for (i,shows) in visiblePaws(f).enumerated() where shows { counts[i]+=1 }
                    }
                    leastCorner = min(leastCorner, counts.min()!)
                }
            }
        }
        print("Native drag, contact and raster paw visibility 7 x 2, minimum \(least)/90")
        print("Native fast reversals at 50% distance, minimum \(leastSwing)/90")
        print("Native six circle landings and corner raster visibility, minimum \(leastCorner)/90")
        precondition(least >= 60 && leastSwing >= 55 && leastCorner >= 55)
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
        guard exactInt(data[2], in: 0...5) != nil, exactInt(data[3], in: 0...2) != nil else { return false }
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
        guard let holder = restLayer else { return }
        for layer in holder.sublayers ?? [] { layer.removeAnimation(forKey: "breath") }
        holder.removeFromSuperlayer()
        restLayer = nil
        needsDisplay = true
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
