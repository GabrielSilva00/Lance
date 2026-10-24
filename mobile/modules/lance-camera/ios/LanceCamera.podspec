Pod::Spec.new do |s|
  s.name           = 'LanceCamera'
  s.version        = '0.1.0'
  s.summary        = 'Captura, overlay de placar, gravação segmentada e live RTMP/SRT do Lance'
  s.author         = 'Lance'
  s.homepage       = 'https://github.com/gabrielsilva00/lance'
  s.platforms      = { :ios => '15.1' }
  s.source         = { git: '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.dependency 'HaishinKit', '~> 2.0'
  s.source_files = '**/*.swift'
end
