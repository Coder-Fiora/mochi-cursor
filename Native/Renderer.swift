import AppKit
import JavaScriptCore
import QuartzCore

struct Frame {
    let data: [Double]
    var index: Int { Int(data[4]) }
    var quiet: Bool { data[3] != 0 }
    var meow: Bool { data[2] != 0 }
    func draw(_ ctx: CGContext, size: Double, marker: Bool) {
        let end = 6 + Int(data[5])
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
            ctx.fillEllipse(in: CGRect(x: -r,y: -r,width: 2*r,height: 2*r))
        }
    }
}

final class Painter {
    let js = JSContext()!
    private let frameFunction: JSValue
    private var error = false
    init() {
        let url = Bundle.main.url(forResource:"engine", withExtension:"js")!
        js.evaluateScript(try! String(contentsOf:url, encoding:.utf8))
        frameFunction = js.objectForKeyedSubscript("nativeFrame")
        js.exceptionHandler = { [weak self] _, e in
            self?.error = true
            NSLog("Mochi draw error %@", e?.toString() ?? "unknown")
        }
    }
    func trim() { JSGarbageCollect(js.jsGlobalContextRef) }
    func snapshot()->String? { js.objectForKeyedSubscript("restState").call(withArguments:[])?.toString() }
    func restore(_ state:String){ js.objectForKeyedSubscript("restoreRest").call(withArguments:[state]) }
    func reset() { js.objectForKeyedSubscript("resetPlayer").call(withArguments: []) }
    func frame(_ args:[Any]) -> Frame? {
        return decode(frameFunction.call(withArguments:args))
    }
    func rest(_ t:Double,coat:Int)->Frame?{
        return decode(js.objectForKeyedSubscript("restFrame").call(withArguments:[t,coat]))
    }
    private func decode(_ input:JSValue?)->Frame?{
        guard !error,let value=input,!value.isUndefined else{return nil}
        return withExtendedLifetime(value) {
            let count = JSObjectGetTypedArrayLength(js.jsGlobalContextRef, value.jsValueRef, nil)
            guard count > 6, count < 50000,
                  let ptr = JSObjectGetTypedArrayBytesPtr(js.jsGlobalContextRef, value.jsValueRef, nil) else { return nil }
            let data = Array(UnsafeBufferPointer(start: ptr.assumingMemoryBound(to: Double.self), count: count))
            return Frame(data: data)
        }
    }
    static func draw(_ data: [Double], _ start: Int, _ end: Int, _ ctx: CGContext) {
        var i = start
        ctx.setLineCap(.round)
        ctx.setLineJoin(.round)
        while i < end {
            let rgb = Int(data[i]), alpha = data[i+1], width = data[i+2], stop = i+4+Int(data[i+3])
            i += 4
            let red = CGFloat(rgb >> 16)/255, green = CGFloat((rgb >> 8) & 255)/255, blue = CGFloat(rgb & 255)/255
            ctx.beginPath()
            while i < stop {
                let op = Int(data[i])
                i += 1
                if op == 3 { ctx.closePath(); continue }
                let p = CGPoint(x:data[i],y:data[i+1])
                i += 2
                switch op {
                case 0: ctx.move(to:p)
                case 1: ctx.addLine(to:p)
                case 2:
                    ctx.addCurve(to: CGPoint(x:data[i+2],y:data[i+3]), control1:p, control2:CGPoint(x:data[i],y:data[i+1]))
                    i += 4
                case 4:
                    let rx = data[i], ry = data[i+1]
                    ctx.addEllipse(in:CGRect(x:p.x-rx,y:p.y-ry,width:rx*2,height:ry*2))
                    i += 2
                default: return
                }
            }
            if width > 0 {
                ctx.setLineWidth(width)
                ctx.setStrokeColor(red:red,green:green,blue:blue,alpha:alpha)
                ctx.strokePath()
            } else {
                ctx.setFillColor(red:red,green:green,blue:blue,alpha:alpha)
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
    var napping:Bool {restLayer != nil}
    // Render the repeating cycle once. Core Animation advances it while JS and
    // drawing stay idle. Bound the cache to about 1 MiB even at the biggest size.
    func beginRest(_ painter:Painter,coat:Int,power:Bool)->Bool{
        guard let sprite=sprite else{return false}
        let side=ceil(size*1.48)
        let pixels=min(132,Int(side*(window?.backingScaleFactor ?? 2)))
        let count=power ? 8:14
        var frames=[CGImage]()
        for i in 0..<count {
            guard let f=painter.rest(Double(i)/Double(count),coat:coat),
                let c=CGContext(data:nil,width:pixels,height:pixels,bitsPerComponent:8,bytesPerRow:pixels*4,space:CGColorSpaceCreateDeviceRGB(),bitmapInfo:CGImageAlphaInfo.premultipliedLast.rawValue) else{return false}
            let k=Double(pixels)/side
            c.translateBy(x:Double(pixels)/2,y:Double(pixels)/2)
            c.scaleBy(x:k,y:-k)
            f.draw(c,size:size,marker:false)
            guard let img=c.makeImage() else{return false}
            frames.append(img)
        }
        wantsLayer=true
        guard let layer=layer else{return false}
        let holder=CALayer(),body=CALayer()
        CATransaction.begin();CATransaction.setDisableActions(true)
        holder.frame=bounds
        let origin=CGPoint(x:bounds.midX+offset.x,y:bounds.midY+offset.y)
        body.frame=CGRect(x:origin.x+sprite.data[0]-side/2,y:origin.y+sprite.data[1]-side/2,width:side,height:side)
        body.contents=frames[0]
        holder.addSublayer(body)
        if marker {
            let dot=CALayer(),r=min(4.0,max(2.7,size/20))+1.4
            dot.frame=CGRect(x:origin.x-r,y:origin.y-r,width:r*2,height:r*2)
            dot.cornerRadius=r;dot.borderColor=NSColor.white.cgColor;dot.borderWidth=1.4
            dot.backgroundColor=CGColor(red:0.98,green:0.18,blue:0.24,alpha:1)
            dot.shadowOpacity=0.36;dot.shadowRadius=1.5;dot.shadowOffset = .zero
            holder.addSublayer(dot)
        }
        let loop=CAKeyframeAnimation(keyPath:"contents")
        loop.values=frames;loop.duration=3.6;loop.repeatCount = .infinity;loop.calculationMode = .discrete
        layer.addSublayer(holder);body.add(loop,forKey:"breath")
        restLayer=holder;needsDisplay=true
        CATransaction.commit()
        return true
    }
    func finishRest(){
        if let holder=restLayer{holder.removeFromSuperlayer();restLayer=nil;needsDisplay=true}
    }
    override var isFlipped: Bool { true }
    override var isOpaque: Bool { false }
    override func draw(_ dirtyRect:NSRect) {
        guard let ctx=NSGraphicsContext.current?.cgContext else { return }
        ctx.clear(bounds)
        if napping {return}
        ctx.translateBy(x: bounds.midX + offset.x, y: bounds.midY + offset.y)
        sprite?.draw(ctx, size:size, marker:marker)
    }
}
