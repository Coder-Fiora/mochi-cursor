import Foundation

// Drive the same serial queue used by the real HAL callbacks, without changing sound settings.
private final class Driver: AudioSource {
    let started = DispatchSemaphore(value: 0)
    var queue: DispatchQueue!
    var device: UInt32? = 42
    var volume: UInt32 = 1
    var systemAdds = 0, deviceAdds = 0, removals = 0, reads = 0
    var system: (() -> Void)?
    var output: (() -> Void)?

    func sample() -> VolumeSample? {
        precondition(!Thread.isMainThread)
        reads += 1
        return device.map { VolumeSample(device: $0, properties: [volume]) }
    }

    func listen(device: UInt32?, queue: DispatchQueue, notify: @escaping () -> Void) -> () -> Void {
        precondition(!Thread.isMainThread)
        self.queue = queue
        if device == nil {
            systemAdds += 1
            system = notify
            started.signal()
        } else {
            deviceAdds += 1
            output = notify
        }
        notify() // the original observer would recursively re-register here
        return {
            self.removals += 1
            self.system?() // simulate notifications from removing a device listener
            notify()
        }
    }
}

@main struct Tests {
    static func main() {
        let d = Driver()
        let observer = VolumeObserver(source: d)
        var calls = 0
        func settle(_ seconds: Double = 0.18) {
            RunLoop.main.run(until: Date(timeIntervalSinceNow: seconds))
        }
        observer.watch { precondition(Thread.isMainThread); calls += 1 }
        precondition(d.started.wait(timeout: .now() + 2) == .success)
        settle()
        let q = d.queue!
        q.sync {
            precondition(d.reads == 2 && d.systemAdds == 1 && d.deviceAdds == 1)
            for _ in 0..<10000 { d.system?(); d.output?() }
        }
        settle()
        q.sync {
            precondition(d.reads == 3 && d.removals == 0)
            d.volume += 1
            for _ in 0..<1000 { d.output?() }
        }
        settle()
        precondition(calls == 1)
        q.sync { d.device = 73; d.system?() }
        settle()
        q.sync {
            precondition(d.systemAdds == 1 && d.deviceAdds == 2 && d.removals == 1)
            d.device = nil; d.system?()
        }
        settle(0.9)
        let reads = q.sync { d.reads }
        settle(0.3)
        q.sync {
            precondition(d.reads == reads)
            d.device = 85; d.system?()
        }
        settle()
        precondition(calls == 1)
        q.sync {
            precondition(d.systemAdds == 1 && d.deviceAdds == 3)
            d.volume += 1; d.output?()
        }
        settle()
        precondition(calls == 2)
        q.sync { d.volume += 1; d.output?() }
        observer.stop()
        observer.stop()
        let last = q.sync { () -> Int in
            precondition(d.removals == 4)
            d.system?(); d.output?()
            return d.reads
        }
        settle()
        precondition(q.sync { d.reads } == last && calls == 2)
        print("PASS immediate registration callbacks, 20000 duplicate events, volume, device handoff, bounded retry and shutdown")
    }
}
