<?php
// CLI smoke test. No WordPress credentials or network requests.
if (PHP_SAPI !== 'cli' && !defined('VBC_TEST_VM')) exit;
define('ABSPATH','/');
define('VBC_CARE_INTAKE_URL','https://fixture.invalid/guest');
define('VBC_MEMBER_CARE_GATEWAY_TOKEN',str_repeat('z',48));
define('VBC_CARE_TURNSTILE_SITE_KEY','sample');
define('VBC_CARE_TURNSTILE_SECRET_KEY','sample');
function add_action($key,$fn){$GLOBALS['hooks'][$key]=$fn;}
function add_shortcode($key,$fn){$GLOBALS['shortcodes'][$key]=$fn;}
function wp_parse_url($url,$part=-1){return parse_url($url,$part);}
function wp_is_uuid($id,$version){return $id==='11111111-1111-4111-8111-111111111111';}
function wp_json_encode($d){return json_encode($d);}
function sanitize_text_field($s){return trim(strip_tags($s));}
function wp_safe_remote_post($url,$args){
 if(strpos($url,'challenges.cloudflare.com')!==false)return ['success'=>$GLOBALS['turnstile'],'hostname'=>'test.invalid','action'=>'vbc_member'];
 if($url!=='https://fixture.invalid/api/integrations/wordpress/membership'||$args['redirection']!==0||$args['headers']['Authorization']!=='Bearer '.str_repeat('z',48))throw new Exception('Wrong endpoint');
 $GLOBALS['calls'][]=json_decode($args['body'],true);
 return ['success'=>true,'reference'=>$GLOBALS['receipt']];
}
function wp_remote_retrieve_body($r){return json_encode($r);}
function wp_remote_retrieve_response_code($r){return 200;}
function is_wp_error($r){return false;}
function wp_unslash($v){return $v;}
function home_url(){return 'https://test.invalid';}
function wp_verify_nonce($nonce,$action){return $nonce==='test'&&$action==='vbc059';}
function wp_enqueue_script(...$args){}
function wp_nonce_field(...$args){}
function esc_attr($x){return htmlspecialchars($x);}
function esc_html($x){return htmlspecialchars($x);}
require __DIR__.'/../wordpress/vbc-membership-059/vbc-membership-059.php';
$receipt='11111111-1111-4111-8111-111111111111';
$input=['name'=>'Example','contact'=>'example@example.com','private'=>'omit','reference'=>$receipt];
$calls=[];
if(vbc059_post($input,'wrong')||count($calls))throw new Exception('No valid receipt');
if(!vbc059_post($input,$receipt)||isset($calls[0]['private']))throw new Exception('Wrong fields');
$receipt='wrong';
if(vbc059_post($input,$input['reference']))throw new Exception('Wrong confirmation');
$form=$shortcodes['vbc_membership_059'];
$_POST=$input+['vbc059_nonce'=>'test','cf-turnstile-response'=>'fixture'];
$turnstile=false;
if(strpos($form(),'Not confirmed')===false||count($calls)!==2)throw new Exception('Turnstile failed open');
$turnstile=true;
$receipt=$input['reference'];
if(strpos($form(),$receipt)===false||count($calls)!==3)throw new Exception('Receipt missing');
echo "PASS WordPress membership bridge: receipt, validation, filtering and retry\n";
