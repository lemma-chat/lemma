import CryptoKit
import Foundation
import Security
import UserNotifications

// Two simulator apps share a disposable access group. One writes the key
// as Expo does and the other invokes the production notification service.
let writer = "chat.lemma.pushcheck"
let service = "coma.push"
let account = Data("notification_key".utf8)
let key = Data(repeating: 0x24, count: 32)
let mode = CommandLine.arguments[1]

func check(_ ok: Bool, _ message: String) {
  if !ok {
    print("FAIL: \(message)")
    exit(1)
  }
}

if Bundle.main.bundleIdentifier == writer {
  // Matches SecureStoreModule.query for requireAuthentication=false and
  // pre-suffix versions. The wrong legacy key must not shadow the new one.
  for name in [service, service + ":no-auth"] {
    var query: [String: Any] = [
      kSecClass as String: kSecClassGenericPassword,
      kSecAttrService as String: name,
      kSecAttrAccount as String: account,
      kSecAttrGeneric as String: account,
      kSecAttrAccessGroup as String: "group." + writer,
    ]
    let status = SecItemDelete(query as CFDictionary)
    check(status == errSecSuccess || status == errSecItemNotFound, "delete \(status)")
    if mode == "missing" || (mode == "legacy" && name != service) { continue }
    if name == service && mode != "legacy" && mode != "both" { continue }
    let bytes = mode == "both" && name == service ? Data(repeating: 0, count: 32) : key
    query[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlock
    query[kSecValueData as String] = Data(bytes.base64EncodedString().utf8)
    let result = SecItemAdd(query as CFDictionary, nil)
    check(result == errSecSuccess, "write \(result)")
  }
} else {
  // Remote notifications become request.content.data via the "body"
  // dictionary in Expo's NotificationContentRecord.serializedNotificationData.
  func deliver(_ fields: [String: String], identifier: String = "test",
               corrupt: Bool = false) throws -> UNNotificationContent {
    var payload: [String: Any] = [
      "v": 1, "title": "Lemma", "body": "Проверка push 🐴", "silent": true, "badge": 3,
    ]
    for (name, value) in fields { payload[name] = value }
    let bytes = try JSONSerialization.data(withJSONObject: payload)
    var combined = try AES.GCM.seal(bytes, using: SymmetricKey(data: key)).combined!
    if corrupt { combined[combined.count - 1] ^= 1 }
    let input = UNMutableNotificationContent()
    input.title = "Lemma"
    input.body = "Fallback"
    input.sound = .default
    input.userInfo = ["c": combined.base64EncodedString()]
    let request = UNNotificationRequest(identifier: identifier, content: input, trigger: nil)
    var results: [UNNotificationContent] = []
    NotificationService().didReceive(request) { results.append($0) }
    check(results.count == 1, "expected one delivery")
    check(results[0].userInfo["c"] == nil, "ciphertext retained")
    return results[0]
  }

  func checkData(_ output: UNNotificationContent, _ expected: [String: String]) {
    let data = output.userInfo["body"] as? [String: String]
    check(data == expected, "incorrect Expo notification data")
  }

  let important = ["url": "/important"]
  let output = try deliver(important, corrupt: mode == "corrupt")
  if mode == "missing" || mode == "corrupt" {
    check(output.body == "Fallback", "unsafe fallback")
    checkData(output, [:])
  } else {
    check(output.body == "Проверка push 🐴", "encrypted body not shown")
    checkData(output, important)
    check(output.badge == 3 && output.sound == nil, "badge or silent flag")
  }
  if mode == "current" {
    let chat = "/chat/0192f0c4-1111-7000-8000-000000000001"
    let message = "0192f0c4-3333-7000-8000-000000000003"
    let reminder = "0192f0c4-4444-7000-8000-000000000004"
    checkData(try deliver(["url": chat]), ["url": chat])
    let route = chat + "?message=" + message + "&reminder=" + reminder
    let fields = ["url": route, "message_id": message, "reminder_id": reminder]
    let alarm = try deliver(fields.merging(["kind": "reminder"]) { _, new in new })
    checkData(alarm, fields)
    check(alarm.categoryIdentifier == "coma.reminder", "missing reminder buttons")
    checkData(try deliver(["url": "https://example.org"]), [:])
    checkData(try deliver([:], identifier: "scheduled-failed", corrupt: true), ["url": "/scheduled"])
  }
}
print("PASS \(mode)")
