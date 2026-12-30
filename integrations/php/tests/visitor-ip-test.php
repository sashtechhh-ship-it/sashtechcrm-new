<?php
// php integrations/php/tests/visitor-ip-test.php
require __DIR__ . '/../visitor-ip.php';
$fails = 0;
function same($got, $want, $label) { global $fails; if ($got !== $want) { $fails++; fwrite(STDERR, "FAIL $label: got " . var_export($got, true) . "\n"); } }
$ip = function (array $s) { return Crm_Visitor_Ip::ip($s); };
same($ip(['REMOTE_ADDR' => '81.2.69.160', 'HTTP_X_FORWARDED_FOR' => '1.1.1.1', 'HTTP_CF_CONNECTING_IP' => '9.9.9.9']), '81.2.69.160', 'direct connection ignores headers');
same($ip(['REMOTE_ADDR' => '162.158.1.1', 'HTTP_CF_CONNECTING_IP' => '81.2.69.160', 'HTTP_X_FORWARDED_FOR' => '81.2.69.160']), '81.2.69.160', 'through Cloudflare');
same($ip(['REMOTE_ADDR' => '2606:4700::1', 'HTTP_CF_CONNECTING_IP' => '2a01:4f8::1']), '2a01:4f8::1', 'Cloudflare over IPv6');
same($ip(['REMOTE_ADDR' => '127.0.0.1', 'HTTP_X_FORWARDED_FOR' => '6.6.6.6, 81.2.69.160']), '81.2.69.160', 'local proxy: rightmost hop');
same($ip(['REMOTE_ADDR' => '10.0.0.2', 'HTTP_X_FORWARDED_FOR' => '6.6.6.6, 81.2.69.160, 172.70.1.1', 'HTTP_CF_CONNECTING_IP' => '81.2.69.160']), '81.2.69.160', 'Cloudflare then local proxy');
same($ip(['REMOTE_ADDR' => '10.0.0.2', 'HTTP_X_FORWARDED_FOR' => '81.2.69.160', 'HTTP_CF_CONNECTING_IP' => '9.9.9.9']), '81.2.69.160', 'CF header ignored without Cloudflare');
same($ip(['REMOTE_ADDR' => '10.0.0.2', 'HTTP_X_REAL_IP' => '81.2.69.160']), '81.2.69.160', 'X-Real-IP from local proxy');
same($ip(['REMOTE_ADDR' => '192.168.1.1']), '', 'private only');
same(Crm_Visitor_Ip::resolve(['REMOTE_ADDR' => '45.1.2.3', 'HTTP_X_FORWARDED_FOR' => '81.2.69.160'], ['45.1.2.0/24'])['ip'], '81.2.69.160', 'custom trusted proxy');
same(Crm_Visitor_Ip::in_cidr('173.245.63.255', '173.245.48.0/20'), true, 'cidr in');
same(Crm_Visitor_Ip::in_cidr('173.245.64.0', '173.245.48.0/20'), false, 'cidr out');
same(Crm_Visitor_Ip::parse('[2001:4860::8888]:443'), '2001:4860::8888', 'parse v6 port');
same(Crm_Visitor_Ip::headers(['REMOTE_ADDR' => '162.158.1.1', 'HTTP_CF_CONNECTING_IP' => '81.2.69.160', 'HTTP_USER_AGENT' => "UA\r\nX: y", 'HTTP_CF_IPCOUNTRY' => 'gb', 'HTTP_CF_IPCITY' => 'London', 'HTTP_CF_TIMEZONE' => 'Europe/London']),
    ['x-visitor-ip' => '81.2.69.160', 'x-visitor-user-agent' => 'UA X: y', 'x-visitor-country' => 'GB', 'x-visitor-city' => 'London', 'x-visitor-timezone' => 'Europe%2FLondon'], 'headers via Cloudflare');
same(Crm_Visitor_Ip::headers(['REMOTE_ADDR' => '81.2.69.160', 'HTTP_CF_IPCOUNTRY' => 'US']), ['x-visitor-ip' => '81.2.69.160'], 'no spoofed country');
same(Crm_Visitor_Ip::headers(['REMOTE_ADDR' => '10.0.0.1']), [], 'nothing to send');
if ($fails) { fwrite(STDERR, "$fails failed\n"); exit(1); }
echo "visitor-ip: all checks passed\n";
