import AppKit

@main
struct DesktopTests {
    static func main() {
        let primary = CGRect(x: 0, y: 0, width: 1440, height: 900)
        let left = CGRect(x: -1920, y: -180, width: 1920, height: 1080)
        let above = CGRect(x: 120, y: 900, width: 1280, height: 720)
        let right = CGRect(x: 1440, y: 20, width: 1600, height: 1000)
        let screens = [primary, left, above, right]
        func pick(_ x: Double, _ y: Double) -> CGRect? {
            screenAt(CGPoint(x: x, y: y), in: screens, frame: { $0 })
        }
        precondition(pick(-0.5, 500) == left && pick(0, 500) == primary)
        precondition(pick(-1920, 900) == left && pick(3040, 1020) == right)
        precondition(pick(800, 900) == above && pick(800, 1620) == above)
        precondition(pick(1439.75, 60) == primary && pick(1440, 60) == right)
        precondition(pick(1441, 0) == nil && pick(-2000, 1800) == nil)
        precondition(screenAt(.zero, in: [CGRect](), frame: { $0 }) == nil)
        let full = FullscreenGuard()
        var queries = 0
        for i in 0..<12000 {
            let n = i % screens.count
            let blocked = full.update(id: UInt32(n+1), bounds: screens[n], now: Double(i)/120) {
                queries += 1
                return [left, right, primary.insetBy(dx: 10, dy: 0)]
            }
            precondition(blocked == (n == 1 || n == 3))
        }
        precondition((45...46).contains(queries))
        full.next = 0
        precondition(!full.update(id: 4, bounds: right, now: 100) { nil })
        precondition(full.lastQueryUnknown)
        full.next = 0
        precondition(full.update(id: 4, bounds: right, now: 100) { [right] })
        precondition(!full.lastQueryUnknown)
        print("PASS 4 displays, gaps and outer edges, 12000 switches, \(queries) simulated window queries, invalidation and recovery")

        for old in 0...7 {
            for current in 0...7 {
                for down in 0...7 {
                    var buttons = WakeButtons(held: old)
                    let expected = current & (~old | down)
                    precondition(buttons.sample(current, down: down) == expected)
                    precondition(buttons.sample(current, down: 0) == expected)
                    precondition(buttons.sample(0, down: 0) == 0)
                    precondition(buttons.sample(old, down: 0) == old)
                }
            }
        }
        print("PASS 512 wake button combinations, held masks, fresh presses and releases")

        let sleeps = [NSWorkspace.willSleepNotification, NSWorkspace.screensDidSleepNotification,
                      NSWorkspace.sessionDidResignActiveNotification]
        let wakes = [NSWorkspace.didWakeNotification, NSWorkspace.screensDidWakeNotification,
                     NSWorkspace.sessionDidBecomeActiveNotification]
        let orders = [[0,1,2],[0,2,1],[1,0,2],[1,2,0],[2,0,1],[2,1,0]]
        for cycle in 0..<3600 {
            var reasons: SuspendReason = []
            for i in orders[cycle % 6] {
                let bit = SuspendReason.reason(for: sleeps[i])
                reasons.insert(bit)
                reasons.insert(bit)
            }
            precondition(reasons.rawValue == 7)
            for (step,i) in orders[(cycle / 6) % 6].enumerated() {
                let bit = SuspendReason.reason(for: wakes[i])
                precondition(reasons.remove(bit) != nil && reasons.remove(bit) == nil)
                precondition(reasons.isEmpty == (step == 2))
            }
        }
        print("PASS 3600 simulated lock, screen sleep and system sleep cycles, 36 interleavings and duplicate events")
    }
}
