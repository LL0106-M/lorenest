import {readFile} from 'node:fs/promises';
import {z} from 'zod';

// Administrative configuration only. Never return this object from a public API.
export async function buildMailSettings(env:NodeJS.ProcessEnv=process.env){
 const account=env.LORENEST_SMTP_ACCOUNT?.trim(),secret=env.LORENEST_SMTP_AUTHORIZATION_CODE?.trim();
 if(!z.email().safeParse(account).success||!secret)throw new Error('请配置 SMTP 发件邮箱和授权码');
 const [confirmation,recovery]=await Promise.all([
  readFile(new URL('../../supabase/templates/confirmation.html',import.meta.url),'utf8'),
  readFile(new URL('../../supabase/templates/recovery.html',import.meta.url),'utf8'),
 ]);
 return {
  smtp_host:'smtp.163.com',smtp_port:'465',smtp_user:account!,smtp_pass:secret,
  smtp_admin_email:account!,smtp_sender_name:'LoreNest 拾知',smtp_max_frequency:60,
  mailer_autoconfirm:false,mailer_otp_exp:600,mailer_otp_length:6,
  mailer_subjects_confirmation:'【LoreNest】你的注册验证码',mailer_templates_confirmation_content:confirmation,
  mailer_subjects_recovery:'【LoreNest】你的密码重置验证码',mailer_templates_recovery_content:recovery,
 };
}
