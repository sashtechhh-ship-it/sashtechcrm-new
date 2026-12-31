<?php
/**
 * Plugin Name: Sash Technologies CRM Connector
 * Plugin URI: https://www.sashtech.digital
 * Description: Connect your WordPress site to the Sash Technologies CRM for lead and traffic tracking
 * Version: 1.6.0
 * Author: Sash Technologies
 * Author URI: https://www.sashtech.digital
 * License: GPL v2 or later
 * Text Domain: seo-dashboard-connector
 */

if (!defined('ABSPATH')) {
    exit;
}

// BEGIN visitor-ip (copy of integrations/php/visitor-ip.php; keep the two the same)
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
// END visitor-ip

class SEO_Dashboard_Connector {

    private $default_api_endpoint = ''; // Set your CRM URL in plugin settings
    private $option_api_key = 'active_solutions_crm_api_key';
    private $option_api_url = 'active_solutions_crm_api_url';

    public function __construct() {
        add_action('admin_menu', array($this, 'add_admin_menu'));
        add_action('admin_init', array($this, 'register_settings'));

        if ($this->is_configured()) {
            add_action('wp_enqueue_scripts', array($this, 'enqueue_source_tracking')); 
            add_action('wpcf7_mail_sent', array($this, 'track_contact_form_7'));
            add_action('gform_after_submission', array($this, 'track_gravity_forms'), 10, 2);
            add_action('wpforms_process_complete', array($this, 'track_wpforms'), 10, 4);
            add_action('elementor_pro/forms/new_record', array($this, 'track_elementor_forms'), 10, 2);
            add_action('forminator_form_after_handle_submit', array($this, 'track_forminator_forms'), 10, 3);

        }
    }

    /**
     * The visitor's own IP address, also when the site sits behind Cloudflare or a proxy.
     * The CRM uses it to show the lead's country, city and time zone.
     */
    private function visitor_ip() {
        return Crm_Visitor_Ip::ip();
    }

    public function enqueue_source_tracking() {
        $endpoint = $this->get_api_url();
        if (strpos($endpoint, 'https://') !== 0 || !wp_http_validate_url($endpoint)) return;
        $parts = wp_parse_url($endpoint);
        if (empty($parts['host']) || !empty($parts['user']) || !empty($parts['pass'])) return;
        $origin = 'https://' . $parts['host'] . (isset($parts['port']) ? ':' . $parts['port'] : '');
        // Only the public script URL is exposed; API credentials stay on the server.
        wp_enqueue_script('active-solutions-crm-source', $origin . '/crm-source.js', array(), '1.4.0', true);
    }

    public function add_admin_menu() {
        add_options_page(
            'SEO Dashboard Settings',
            'SEO Dashboard',
            'manage_options',
            'seo-dashboard-connector',
            array($this, 'settings_page')
        );
    }

    public function register_settings() {
        register_setting('seo_dashboard_settings', $this->option_api_key, array('sanitize_callback' => array($this, 'sanitize_api_key')));
        register_setting('seo_dashboard_settings', $this->option_api_url, array('sanitize_callback' => array($this, 'sanitize_api_url')));
    }

    public function sanitize_api_key($value) {
        $value = is_string($value) ? trim($value) : '';
        if (preg_match('/^[a-f0-9]{64}$/', $value)) return $value;
        add_settings_error('seo_dashboard_settings', 'invalid_key', 'Enter a valid CRM API key.');
        return get_option($this->option_api_key, '');
    }

    public function sanitize_api_url($value) {
        $value = is_string($value) ? esc_url_raw(trim($value)) : '';
        if (strpos($value, 'https://') === 0 && wp_http_validate_url($value)) return $value;
        add_settings_error('seo_dashboard_settings', 'invalid_url', 'Enter a public HTTPS CRM endpoint.');
        return get_option($this->option_api_url, '');
    }

    public function settings_page() {
        if (!current_user_can('manage_options')) return;
        ?>
        <div class="wrap">
            <h1>SEO Dashboard Connector</h1>
            <p>Connect your WordPress site to your SEO Dashboard to track leads and conversions.</p>

            <form method="post" action="options.php">
                <?php
                settings_fields('seo_dashboard_settings');
                do_settings_sections('seo_dashboard_settings');
                ?>
                <table class="form-table">

                    <!-- API KEY -->
                    <tr valign="top">
                        <th scope="row">API Key</th>
                        <td>
                            <input type="password" autocomplete="new-password"
                                   name="<?php echo $this->option_api_key; ?>"
                                   value="<?php echo esc_attr(get_option($this->option_api_key)); ?>"
                                   class="regular-text"
                                   placeholder="Enter your API key" />
                            <p class="description">
                                Get your API key from your dashboard.
                            </p>
                        </td>
                    </tr>

                    <!-- API URL -->
                    <tr valign="top">
                        <th scope="row">API Endpoint URL</th>
                        <td>
                            <input type="text"
                                   name="<?php echo $this->option_api_url; ?>"
                                   value="<?php echo esc_attr(get_option($this->option_api_url)); ?>"
                                   class="regular-text"
                                   placeholder="https://your-api-endpoint.com" />
                            <p class="description">
                                Leave empty to use the default endpoint.
                            </p>
                        </td>
                    </tr>

                </table>

                <?php submit_button(); ?>
            </form>

            <?php if ($this->is_configured()): ?>
                <div class="notice notice-success">
                    <p><strong>Status:</strong> Connected to API</p>
                </div>
            <?php endif; ?>
        </div>
        <?php
    }

    private function is_configured() {
        return !empty(get_option($this->option_api_key));
    }

    private function get_api_url() {
        $custom_url = get_option($this->option_api_url);
        return !empty($custom_url) ? $custom_url : $this->default_api_endpoint;
    }

    private function submission_page_url($candidate = '') {
        $home_host = wp_parse_url(home_url(), PHP_URL_HOST);
        foreach (array($candidate, wp_get_referer()) as $url) {
            if (!is_string($url) || !preg_match('#^https?://#i', $url)) continue;
            $host = wp_parse_url($url, PHP_URL_HOST);
            if ($host && strtolower(preg_replace('/^www\./i', '', $host)) === strtolower(preg_replace('/^www\./i', '', $home_host))) return esc_url_raw($url);
        }
        return !wp_doing_ajax() && is_singular() ? get_permalink() : '';
    }

    private function send_lead($data) {
        $api_key = get_option($this->option_api_key);

        if (empty($api_key)) {
            return false;
        }

        $endpoint = $this->get_api_url();
        if (!preg_match('/^[a-f0-9]{64}$/', $api_key) || strpos($endpoint, 'https://') !== 0 || !wp_http_validate_url($endpoint)) return false;
        $lead_data = array(
            'type' => 'form',
            'source' => $this->get_traffic_source(),
            'data' => $data
        );

        $response = wp_safe_remote_post($endpoint, array(
            'method' => 'POST',
            'timeout' => 30,
            // The visitor's address and location travel in headers, so the CRM records the
            // visitor and not this website's server.
            'headers' => array_merge(Crm_Visitor_Ip::headers(), array('Content-Type' => 'application/json', 'x-crm-api-key' => $api_key)),
            'redirection' => 0,
            'sslverify' => true,
            'body' => json_encode($lead_data),
        ));

        if (is_wp_error($response)) {
            error_log('CRM connector delivery failed.');
            return false;
        }

        $status = wp_remote_retrieve_response_code($response);
        return $status >= 200 && $status < 300;
    }

    private function get_traffic_source() {
        if (isset($_SERVER['HTTP_REFERER'])) {
            $referer = $_SERVER['HTTP_REFERER'];

            if (strpos($referer, 'google') !== false ||
                strpos($referer, 'bing') !== false ||
                strpos($referer, 'yahoo') !== false) {
                return 'organic';
            }

            if (strpos($referer, 'facebook') !== false ||
                strpos($referer, 'twitter') !== false ||
                strpos($referer, 'linkedin') !== false) {
                return 'social';
            }

            return 'referral';
        }

        return 'direct';
    }

    public function track_contact_form_7($contact_form) {
        $submission = WPCF7_Submission::get_instance();

        if ($submission) {
            $posted_data = $submission->get_posted_data();

            $data = array(
                'form_type' => 'Contact Form 7',
                'form_id' => $contact_form->id(),
                'form_title' => $contact_form->title(),
                'fields' => $posted_data,
                'url' => $this->submission_page_url(),
                'user_agent' => $_SERVER['HTTP_USER_AGENT'] ?? '',
                'ip_address' => $this->visitor_ip(),
            );

            $this->send_lead($data);
        }
    }

    public function track_gravity_forms($entry, $form) {
        $data = array(
            'form_type' => 'Gravity Forms',
            'form_id' => $form['id'],
            'form_title' => $form['title'],
            'fields' => $entry,
            'url' => $this->submission_page_url($entry['source_url'] ?? ''),
            'user_agent' => $entry['user_agent'] ?? '',
            'ip_address' => $this->visitor_ip(),
        );

        $this->send_lead($data);
    }

    public function track_wpforms($fields, $entry, $form_data, $entry_id) {
        $data = array(
            'form_type' => 'WPForms',
            'form_id' => $form_data['id'],
            'form_title' => $form_data['settings']['form_title'],
            'fields' => $fields,
            'url' => $this->submission_page_url(),
            'user_agent' => $_SERVER['HTTP_USER_AGENT'] ?? '',
            'ip_address' => $this->visitor_ip(),
            // 'allfields' => 
        );

        $this->send_lead($data);
    }

    public function track_elementor_forms($record, $handler) {
        $form_name = $record->get_form_settings('form_name');
        $raw_fields = $record->get('fields');

        $fields = array();
        foreach ($raw_fields as $id => $field) {
            $fields[$field['title']] = $field['value'];
        }

        $data = array(
            'form_type' => 'Elementor Pro',
            'form_id' => $record->get_form_settings('id'),
            'form_title' => $form_name,
            'fields' => $fields,
            'url' => $this->submission_page_url(),
            'user_agent' => $_SERVER['HTTP_USER_AGENT'] ?? '',
            'ip_address' => $this->visitor_ip(),
        );

        $this->send_lead($data);
    }
    // Track Forminator Forms submissions
public function track_forminator_forms( $form_id, $response, $entry_id ) {

    // Load full entry object
    $entry = Forminator_Form_Entry_Model::get_instance( $entry_id );
    if ( ! $entry ) return;

    // Load form settings
    $form = Forminator_API::get_form( $form_id );
    $form_title = isset( $form->settings['formName'] ) ? $form->settings['formName'] : 'Forminator Form';

    // Extract fields correctly
    $fields = array();
    foreach ( $entry->meta_data as $key => $meta ) {
        $fields[$meta['name']] = $meta['value'];
    }

    $data = array(
        'form_type'  => 'Forminator',
        'form_id'    => $form_id,
        'form_title' => $form_title,
        'fields'     => $fields,
        'url'        => $this->submission_page_url(),
        'user_agent' => $_SERVER['HTTP_USER_AGENT'] ?? '',
        'ip_address' => $this->visitor_ip(),
    );

    $this->send_lead($data);
}


}

new SEO_Dashboard_Connector();
