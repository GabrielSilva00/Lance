import ExpoModulesCore
import Foundation

/// ESQUELETO — ver modules/lance-camera/README.md.
public class LanceCameraModule: Module {
  public func definition() -> ModuleDefinition {
    Name("LanceCamera")
    Events("onSegment", "onLiveState", "onThermal", "onError")

    Constant("supportsLive") { false }

    AsyncFunction("startSession") { (_: [String: Any]) in
      // TODO: AVCaptureSession + HaishinKit MediaMixer, gravação TS segmentada,
      // emitir "onSegment" a cada segmento fechado.
      throw Exception(name: "NotImplemented", description: "captura nativa ainda não implementada")
    }
    AsyncFunction("stopSession") {}
    AsyncFunction("flushSegment") { () -> [String: Any]? in nil }
    AsyncFunction("startLive") { (_: String, _: Int) in
      throw Exception(name: "NotImplemented", description: "live nativa ainda não implementada")
    }
    AsyncFunction("stopLive") {}
    Function("setLiveBitrate") { (_: Int) in }
    Function("setOverlay") { (_: [String: Any]) in }

    AsyncFunction("concatSegments") { (uris: [String], outputUri: String, _: Double) -> [String: Any] in
      let out = URL(string: outputUri)!
      FileManager.default.createFile(atPath: out.path, contents: nil)
      let handle = try FileHandle(forWritingTo: out)
      defer { try? handle.close() }
      for u in uris { handle.write(try Data(contentsOf: URL(string: u)!)) }
      let size = (try FileManager.default.attributesOfItem(atPath: out.path)[.size] as? NSNumber)?.intValue ?? 0
      return ["uri": outputUri, "bytes": size]
    }
    AsyncFunction("deleteFiles") { (uris: [String]) in
      for u in uris { if let url = URL(string: u) { try? FileManager.default.removeItem(at: url) } }
    }

    Function("getThermalState") { () -> String in
      switch ProcessInfo.processInfo.thermalState {
      case .nominal: return "nominal"
      case .fair: return "fair"
      case .serious: return "serious"
      case .critical: return "critical"
      @unknown default: return "nominal"
      }
    }

    View(LanceCameraView.self) {}
  }
}

/// Preview. TODO: hospedar o MTHKView do HaishinKit.
class LanceCameraView: ExpoView {}
