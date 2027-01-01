import Foundation
import JavaScriptCore

// Offline oracle for stage.cjs. Pass exactly the inputs sampled by the
// pointer handlers to the shipping Painter and VoicePlayer. A length
// prefix lets Node check every binary64 command without rounding to JSON.
@main
struct NativeReplay {
    static func main() throws {
        let input = FileHandle.standardInput.readDataToEndOfFile()
        let rows = try JSONSerialization.jsonObject(with: input) as! [[Any]]
        let painter: Painter? = Painter()
        guard let painter = painter else { fatalError("Missing engine.js next to replay executable") }
        painter.js.evaluateScript("Math.random=()=>.5")
        let output = FileHandle.standardOutput
        func send(_ bytes: Data) {
            var length = UInt32(bytes.count).littleEndian
            output.write(withUnsafeBytes(of: &length) { Data($0) })
            output.write(bytes)
        }
        for args in rows {
            guard let frame = painter.frame(args) else { fatalError("Invalid frame") }
            send(frame.data.withUnsafeBytes { Data($0) })
        }
        let coat = rows[0][9] as! Int
        for cue in [VoiceCue.call, .pet, .tap, .lift, .land] {
            let name = voiceName(coat: coat, reply: cue.reply, variant: 0)
            let source = try Data(contentsOf: URL(fileURLWithPath: "Assets/\(name).wav"))
            guard let wave = VoicePlayer.render(source, cue: cue, coat: coat, variant: 0, js: painter.js)
                else { fatalError("Invalid WAV") }
            send(wave)
        }
    }
}
