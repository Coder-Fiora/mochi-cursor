import AVFoundation
import JavaScriptCore

let petVoices=["shiba","corgi","bunny","hamster","fox","panda"]
func voiceName(coat:Int,reply:Bool,variant:Int) -> String {
    if petVoices.indices.contains(coat-8) {
        return petVoices[coat-8] + (reply ? "_reply" : "")
    }
    if reply {return "purr"}
    let voices=["meow","chirp","soft"]
    return voices[voices.indices.contains(variant) ? variant : Int.random(in:0..<voices.count)]
}

// Matches Mochi.Cue. JavaScriptCore and WKWebView use the same player.
enum VoiceCue: Int {
    case call = 1, pet, tap, lift, land
    var reply: Bool { self == .pet || self == .tap || self == .land }
}

final class VoicePlayer: NSObject, AVAudioPlayerDelegate {
    private var current: AVAudioPlayer?
    private var recordings = [String: Data]()
    private(set) var cue: VoiceCue?
    private var preview = false
    private var lastCue: VoiceCue?
    private var lastCoat = -1
    private var started = -1.0
    private(set) var volume = 100

    static func percentage(_ raw: Any?) -> Int? {
        guard let n = raw as? NSNumber, CFGetTypeID(n) != CFBooleanGetTypeID(),
              let v = Int(exactly: n.doubleValue), (0...100).contains(v) else { return nil }
        return v
    }

    func setVolume(_ value: Int) {
        volume = min(100, max(0, value))
        if volume == 0 { recover() }
        else { current?.volume = Float(volume) / 100 }
    }

    func stopPreview() { if preview { recover() } }

    func stop() {
        current?.delegate = nil
        current?.stop()
        current = nil
        cue = nil
        preview = false
    }

    // AVAudioPlayer instances can remain allocated across a display wake or
    // output-device change while their decoder no longer has a valid route.
    // Drop the instance and its cooldown so the next cue creates a clean
    // decoder on the current default output.
    func recover() {
        stop()
        started = -10
        lastCue = nil
        lastCoat = -1
    }

    func audioPlayerDidFinishPlaying(_ player: AVAudioPlayer, successfully flag: Bool) {
        guard player === current else { return }
        if flag { stop() } else { recover() }
    }

    func audioPlayerDecodeErrorDidOccur(_ player: AVAudioPlayer, error: Error?) {
        if player === current { recover() }
    }

    func audioPlayerBeginInterruption(_ player: AVAudioPlayer) {
        if player === current { recover() }
    }

    // Only cross the bridge on a sound event. Copy the samples while the
    // typed array is alive, without keeping a JS pointer across JS calls.
    static func render(_ source: Data, cue: VoiceCue, coat: Int, variant: Int, js: JSContext) -> Data? {
        guard (44...262144).contains(source.count),
              let array = js.objectForKeyedSubscript("Uint8Array")?.construct(withArguments: [source.count]),
              let mixer = js.objectForKeyedSubscript("voiceWave") else { return nil }
        let ctx = js.jsGlobalContextRef
        var error: JSValueRef?
        guard JSObjectGetTypedArrayByteLength(ctx, array.jsValueRef, &error) == source.count, error == nil,
              let dest = JSObjectGetTypedArrayBytesPtr(ctx, array.jsValueRef, &error), error == nil else { return nil }
        source.copyBytes(to: dest.assumingMemoryBound(to: UInt8.self), count: source.count)
        guard let result = mixer.call(withArguments: [array, cue.rawValue, coat, variant]) else { return nil }
        return withExtendedLifetime(result) {
            guard JSValueGetTypedArrayType(ctx, result.jsValueRef, &error) == kJSTypedArrayTypeUint8Array,
                  error == nil else { return nil }
            let count = JSObjectGetTypedArrayByteLength(ctx, result.jsValueRef, &error)
            guard error == nil, (44...source.count).contains(count),
                  let ptr = JSObjectGetTypedArrayBytesPtr(ctx, result.jsValueRef, &error), error == nil else { return nil }
            return Data(bytes: ptr, count: count)
        }
    }

    // Only the immutable bundled recordings are reusable across devices.
    // Never retain a decoder or a mixed response for the next gesture.
    private func recording(_ name: String) -> Data? {
        if let data = recordings[name] { return data }
        guard let url = Bundle.main.url(forResource: name, withExtension: "wav"),
              let data = try? Data(contentsOf: url) else { return nil }
        recordings[name] = data
        return data
    }

    func play(_ event: VoiceCue, coat: Int, voice: Int, engine: Painter?, preview: Bool) {
        let now = ProcessInfo.processInfo.systemUptime
        let same = lastCue == event && lastCoat == coat
        guard volume > 0, now - started >= (same ? 0.32 : 0.12) else { return }
        let variant = (0...2).contains(voice) ? voice : Int.random(in: 0...2)
        let name = voiceName(coat: coat, reply: event.reply, variant: variant)
        guard let js = engine?.js,
              let source = recording(name),
              let data = Self.render(source, cue: event, coat: coat, variant: variant, js: js),
              let player = try? AVAudioPlayer(data: data) else { return }
        player.volume = Float(volume) / 100
        guard player.prepareToPlay() else { return }
        stop()
        player.delegate = self
        current = player
        self.preview = preview
        cue = event
        started = now
        lastCue = event
        lastCoat = coat
        guard player.play() else {
            recover()
            return
        }
    }
}
