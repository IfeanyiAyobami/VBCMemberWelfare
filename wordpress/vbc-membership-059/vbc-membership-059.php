<?php
/*
Plugin Name: Vine Branch Membership • Office review
Description: For Elementor Pro form “VBC Membership” or [vbc_membership_059]. Server-to-server delivery; activation never posts existing submissions.
Version: 1.0.0
*/
defined('ABSPATH') || exit;
function vbc059_post($input,$rid) {
 if (!defined('VBC_CARE_INTAKE_URL') || !defined('VBC_MEMBER_CARE_GATEWAY_TOKEN') || strlen(VBC_MEMBER_CARE_GATEWAY_TOKEN)<32) return false;
 $url=wp_parse_url(VBC_CARE_INTAKE_URL);
 if (!$url || ($url['scheme']??'')!=='https' || empty($url['host']) || !wp_is_uuid($rid,4)) return false;
 $body=['reference'=>$rid];
 foreach(['name','contact','address','occupation','birthday','anniversary','marital','joined','cfc','team','cell','email'] as $field){
  if(isset($input[$field]) && is_string($input[$field])) $body[$field]=sanitize_text_field($input[$field]);
 }
 $r=wp_safe_remote_post('https://'.$url['host'].'/api/integrations/wordpress/membership',[
  'timeout'=>15,'redirection'=>0,'headers'=>['Authorization'=>'Bearer '.VBC_MEMBER_CARE_GATEWAY_TOKEN,'Content-Type'=>'application/json'],'body'=>wp_json_encode($body)]);
 if(is_wp_error($r)||wp_remote_retrieve_response_code($r)!==200)return false;
 $reply=json_decode(wp_remote_retrieve_body($r),true);
 return ($reply['success']??false)===true && ($reply['reference']??'')===$rid;
}
add_action('elementor_pro/forms/new_record',function($record,$handler){
 if($record->get_form_settings('form_name')!=='VBC Membership')return;
 $fields=[];
 foreach($record->get('fields') as $key=>$item)$fields[$key]=$item['value'];
 $rid=$fields['reference']??'';
 if(!is_string($rid)||!vbc059_post($fields,$rid)){
    $handler->add_error('contact','We could not confirm receipt. Please check the details and retry.');
    $handler->add_error_message('Membership receipt not confirmed. Please keep this page open and retry.');
 }
},30,2);
add_action('wp_footer',function(){ ?>
<script>
document.addEventListener('submit',function(e){
 const f=e.target;if(!f.matches('form[name="VBC Membership"],form[data-vbc059]'))return;
 const r=f.querySelector('[name="form_fields[reference]"],[name="reference"]');
 if(r&&!r.value&&window.crypto&&crypto.randomUUID)r.value=crypto.randomUUID();
},true);
document.addEventListener('reset',function(e){
 const f=e.target;if(!f.matches('form[name="VBC Membership"]'))return;
 const r=f.querySelector('[name="form_fields[reference]"]');
 if(r)r.defaultValue='';
},true);
</script>
<?php });
add_shortcode('vbc_membership_059',function(){
 if(!defined('VBC_CARE_TURNSTILE_SITE_KEY')||!defined('VBC_CARE_TURNSTILE_SECRET_KEY')||!defined('VBC_MEMBER_CARE_GATEWAY_TOKEN')||!defined('VBC_CARE_INTAKE_URL'))return 'Please contact the church office for the membership form.';
 $message='';$input=[];$rid='';
 if(isset($_POST['vbc059_nonce']))$message='The form has expired. Refresh the page and try again.';
 if(isset($_POST['vbc059_nonce'])&&is_string($_POST['vbc059_nonce'])&&wp_verify_nonce(sanitize_text_field(wp_unslash($_POST['vbc059_nonce'])),'vbc059')){
 $input=wp_unslash($_POST);
 $rid=sanitize_text_field($input['reference']??'');
 if(!is_string($rid)||!wp_is_uuid($rid,4))$rid=wp_generate_uuid4();
 $token=sanitize_text_field($input['cf-turnstile-response']??'');
 $verify=wp_safe_remote_post('https://challenges.cloudflare.com/turnstile/v0/siteverify',['timeout'=>8,'body'=>['secret'=>VBC_CARE_TURNSTILE_SECRET_KEY,'response'=>$token]]);
 $check=is_wp_error($verify)?[]:json_decode(wp_remote_retrieve_body($verify),true);
 if(!empty($check['success']) && ($check['action']??'')==='vbc_member' && ($check['hostname']??'')===wp_parse_url(home_url(),PHP_URL_HOST) && vbc059_post($input,$rid))return '<p role="status">Thank you. The church office received your details. Reference: '.esc_html($rid).'</p>';
 $message='Not confirmed. Please check your details and retry.';
 }
 wp_enqueue_script('vbc059-check','https://challenges.cloudflare.com/turnstile/v0/api.js',[],null,true);
 ob_start();?>
 <form data-vbc059 autocomplete="on" method="post" style="max-width:620px;margin:auto;display:grid;gap:16px">
 <h2>We want to know you better</h2><p>Help the Vine Branch Church office check your membership details. Only your name and contact are required.</p>
 <?php if($message)echo '<p role="alert">'.esc_html($message).'</p>';
 wp_nonce_field('vbc059','vbc059_nonce');?>
 <input type="hidden" name="reference" value="<?php echo esc_attr($rid);?>">
 <?php foreach(['name'=>'Full name','contact'=>'Phone or email','address'=>'Home address','email'=>'Email','occupation'=>'Occupation','birthday'=>'Birthday (day and month)','marital'=>'Marital status','anniversary'=>'Wedding anniversary (day and month)','joined'=>'Officially joined? Yes or No','cfc'=>'Completed CFC? Yes or No','cell'=>'Home Cell','team'=>'Activity team'] as $k=>$label): ?>
 <label><?php echo esc_html($label);?><input style="display:block;width:100%;min-height:50px;border:1px solid #8b8fa7;border-radius:12px" type="<?php echo $k==='email'?'email':'text';?>" name="<?php echo esc_attr($k);?>" maxlength="<?php echo (int)(['name'=>160,'contact'=>254,'address'=>600,'email'=>254,'occupation'=>150,'birthday'=>10,'marital'=>40,'anniversary'=>10,'joined'=>20,'cfc'=>20,'cell'=>160,'team'=>160][$k]);?>" value="<?php echo esc_attr(is_string($input[$k]??null)?$input[$k]:'');?>" <?php if(in_array($k,['name','contact'],true))echo 'required';?>></label>
 <?php endforeach;?>
 <div class="cf-turnstile" data-action="vbc_member" data-sitekey="<?php echo esc_attr(VBC_CARE_TURNSTILE_SITE_KEY);?>"></div>
 <button type="submit" style="min-height:54px;border-radius:12px;background:#000956;color:white">Send to the church office</button>
 </form>
 <?php return ob_get_clean();
});
