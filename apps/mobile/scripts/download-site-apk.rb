# frozen_string_literal: true

# Run on the signing Mac from apps/mobile. Only read Play's generated APKs.
require 'digest'
require 'dotenv'
require 'fileutils'
require 'google/apis/androidpublisher_v3'
require 'googleauth'
require 'open3'
require 'tempfile'

package = 'com.comamessenger.app'
certificate = 'd9db437c971c96c0089a3e4e9226b7b60119e073f3cabb558ea44ae8b1f1fe45'
version = Integer(ARGV.fetch(0))
Dotenv.load('.env')
service = Google::Apis::AndroidpublisherV3::AndroidPublisherService.new
File.open(ENV.fetch('GOOGLE_PLAY_SERVICE_ACCOUNT_PATH')) do |key|
  service.authorization = Google::Auth::ServiceAccountCredentials.make_creds(
    json_key_io: key, scope: 'https://www.googleapis.com/auth/androidpublisher'
  )
end

begin
  keys = service.list_generatedapks(package, version).generated_apks
  signer = Array(keys).find { |k| k.certificate_sha256_hash.delete(':').downcase == certificate }
  abort 'Expected Play signing certificate not found' unless signer

  # Use the variant that supports our minimum Android version (8.0).
  variants = signer.targeting_info.variant.select do |v|
    v.targeting.sdk_version_targeting.value.map(&:min) == [26]
  end
  abort 'Expected one Android 8 variant' unless variants.one?
  parts = Array(signer.unprotected_generated_split_apks).select do |apk|
    apk.variant_id == variants.first.variant_number
  end
  unless parts.one? && parts.first.module_name == 'base' && parts.first.split_id.to_s.empty?
    abort 'No standalone Play-signed base APK. Check the android-apk build and variant splits.'
  end

  dir = 'build/android'
  FileUtils.mkdir_p(dir)
  Tempfile.create(['site-', '.apk'], dir) do |file|
    file.close
    service.download_generatedapk(package, version, parts.first.download_id, download_dest: file.path)
    certs, status = Open3.capture2('apksigner', 'verify', '--print-certs', file.path)
    abort 'Invalid APK signature' unless status.success? && certs.include?("Signer #1 certificate SHA-256 digest: #{certificate}")
    info, status = Open3.capture2('aapt', 'dump', 'badging', file.path)
    abort 'Unexpected APK identity' unless status.success? && info.start_with?("package: name='#{package}' versionCode='#{version}' ")
    name = info[/versionName='([0-9]+\.[0-9]+\.[0-9]+)'/, 1]
    abort 'Unexpected version name' unless name
    target = "lemma-#{name}-#{version}.apk"
    FileUtils.mv(file.path, File.join(dir, target))
    puts "#{Digest::SHA256.file(File.join(dir, target)).hexdigest}  #{target}"
  end
rescue Google::Apis::Error => e
  abort "Google Play request failed (#{e.status_code})"
end
