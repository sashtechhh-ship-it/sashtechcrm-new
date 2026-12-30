<?php
/**
 * Finds the real visitor IP address behind Cloudflare and other proxies, and builds the
 * x-visitor-* headers the CRM reads when a website forwards a lead from its own server.
 *
 * Self-contained (PHP 7.0+). The same file is used by the WordPress plugin and the PHP websites.
 *
 * Rules:
 * - When the server is reached directly (REMOTE_ADDR is a public, non-proxy address), that address
 *   is the visitor and request headers are ignored, because a visitor can write them.
 * - Behind a proxy, X-Forwarded-For is read from the right, skipping known proxies: private and
 *   reserved addresses, Cloudflare's published ranges and any ranges in CRM_TRUSTED_PROXIES
 *   (constant or environment variable, comma separated CIDRs).
 * - CF-Connecting-IP / True-Client-IP are only used when the request really came through Cloudflare.
 */
if (!class_exists('Crm_Visitor_Ip')) {
final class Crm_Visitor_Ip
{
    /** https://www.cloudflare.com/ips/ (checked 2026-12-29). */
    const CLOUDFLARE = array(
        '173.245.48.0/20', '103.21.244.0/22', '103.22.200.0/22', '103.31.4.0/22', '141.101.64.0/18', '108.162.192.0/18',
        '190.93.240.0/20', '188.114.96.0/20', '197.234.240.0/22', '198.41.128.0/17', '162.158.0.0/15', '104.16.0.0/13',
        '104.24.0.0/14', '172.64.0.0/13', '131.0.72.0/22',
        '2400:cb00::/32', '2606:4700::/32', '2803:f800::/32', '2405:b500::/32', '2405:8100::/32', '2a06:98c0::/29', '2c0f:f248::/32',
    );

    /** One IP from a header value, or ''. */
    public static function parse($raw)
    {
        if (!is_string($raw)) return '';
        $ip = trim($raw, " \t\"");
        if ($ip !== '' && $ip[0] === '[' && strpos($ip, ']') !== false) $ip = substr($ip, 1, strpos($ip, ']') - 1);
        elseif (preg_match('/^(\d+\.\d+\.\d+\.\d+):\d+$/', $ip, $m)) $ip = $m[1];
        if (preg_match('/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i', $ip, $m)) $ip = $m[1];
        return filter_var($ip, FILTER_VALIDATE_IP) ? strtolower($ip) : '';
    }

    public static function in_cidr($ip, $cidr)
    {
        $parts = explode('/', trim($cidr), 2);
        $a = @inet_pton($ip);
        $b = @inet_pton($parts[0]);
        if ($a === false || $b === false || strlen($a) !== strlen($b)) return false;
        $bits = isset($parts[1]) ? (int)$parts[1] : strlen($a) * 8;
        if ($bits < 0 || $bits > strlen($a) * 8) return false;
        $bytes = intdiv($bits, 8);
        if ($bytes && substr($a, 0, $bytes) !== substr($b, 0, $bytes)) return false;
        $rest = $bits % 8;
        if ($rest === 0) return true;
        $mask = (0xff << (8 - $rest)) & 0xff;
        return (ord($a[$bytes]) & $mask) === (ord($b[$bytes]) & $mask);
    }

    public static function is_public($ip)
    {
        return (bool)filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE)
            && !self::in_cidr($ip, '100.64.0.0/10');
    }

    public static function is_cloudflare($ip)
    {
        foreach (self::CLOUDFLARE as $range) if (self::in_cidr($ip, $range)) return true;
        return false;
    }

    private static function trusted_ranges()
    {
        $list = defined('CRM_TRUSTED_PROXIES') ? (string)constant('CRM_TRUSTED_PROXIES') : (string)getenv('CRM_TRUSTED_PROXIES');
        return array_values(array_filter(array_map('trim', explode(',', $list))));
    }

    private static function is_proxy($ip, array $extra)
    {
        if (!self::is_public($ip) || self::is_cloudflare($ip)) return true;
        foreach ($extra as $range) if (self::in_cidr($ip, $range)) return true;
        return false;
    }

    /** @return array{ip:string,via_cloudflare:bool} */
    public static function resolve(array $server = null, array $trusted = null)
    {
        $server = $server === null ? $_SERVER : $server;
        $extra = $trusted === null ? self::trusted_ranges() : $trusted;
        $get = function ($key) use ($server) {
            return isset($server[$key]) && is_string($server[$key]) ? $server[$key] : '';
        };
        $remote = self::parse($get('REMOTE_ADDR'));
        if ($remote !== '' && !self::is_proxy($remote, $extra)) return array('ip' => $remote, 'via_cloudflare' => false);

        $chain = array();
        if ($get('HTTP_X_FORWARDED_FOR') !== '') foreach (explode(',', $get('HTTP_X_FORWARDED_FOR')) as $hop) $chain[] = self::parse($hop);
        if ($remote !== '') $chain[] = $remote;
        $via = false;
        $ip = '';
        for ($i = count($chain) - 1; $i >= 0; $i--) {
            if ($chain[$i] === '') break;
            if (self::is_proxy($chain[$i], $extra)) {
                if (self::is_cloudflare($chain[$i])) $via = true;
                continue;
            }
            $ip = $chain[$i];
            break;
        }
        if ($ip === '' && $remote !== '') {
            $real = self::parse($get('HTTP_X_REAL_IP'));
            if ($real !== '' && self::is_cloudflare($real)) $via = true;
            elseif ($real !== '' && !self::is_proxy($real, $extra)) $ip = $real;
        }
        if ($via) {
            $cf = self::parse($get('HTTP_CF_CONNECTING_IP'));
            if ($cf === '') $cf = self::parse($get('HTTP_TRUE_CLIENT_IP'));
            if ($cf !== '' && self::is_public($cf)) $ip = $cf;
        }
        return array('ip' => $ip, 'via_cloudflare' => $via);
    }

    public static function ip(array $server = null)
    {
        $r = self::resolve($server);
        return $r['ip'];
    }

    /** Headers to send with the lead, as name => value. Empty when the visitor is unknown. */
    public static function headers(array $server = null)
    {
        $server = $server === null ? $_SERVER : $server;
        $r = self::resolve($server);
        if ($r['ip'] === '') return array();
        $clean = function ($v, $max) {
            return substr(trim(preg_replace('/[\r\n]+/', ' ', is_string($v) ? $v : '')), 0, $max);
        };
        $out = array('x-visitor-ip' => $r['ip']);
        $ua = $clean(isset($server['HTTP_USER_AGENT']) ? $server['HTTP_USER_AGENT'] : '', 500);
        if ($ua !== '') $out['x-visitor-user-agent'] = $ua;
        if ($r['via_cloudflare']) {
            // Cloudflare adds these when "Add visitor location headers" is on (country is always sent).
            $cc = strtoupper($clean(isset($server['HTTP_CF_IPCOUNTRY']) ? $server['HTTP_CF_IPCOUNTRY'] : '', 2));
            if (preg_match('/^[A-Z]{2}$/', $cc) && $cc !== 'XX' && $cc !== 'T1') $out['x-visitor-country'] = $cc;
            foreach (array('HTTP_CF_REGION' => 'x-visitor-region', 'HTTP_CF_IPCITY' => 'x-visitor-city', 'HTTP_CF_TIMEZONE' => 'x-visitor-timezone') as $key => $name) {
                $v = $clean(isset($server[$key]) ? $server[$key] : '', 100);
                if ($v !== '') $out[$name] = rawurlencode($v);
            }
        }
        return $out;
    }
}
}
