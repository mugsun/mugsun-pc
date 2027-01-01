import request from '@/utils/http'

/**
 * 登录
 * @param params 登录参数
 * @returns 登录响应
 */
export function fetchLogin(params: Api.Auth.LoginParams) {
  return request.post<Api.Auth.LoginResponse>({
    url: '/api/auth/login',
    params,
    // 登录页自带常驻 ElAlert 展示后端错误文案，禁用全局 toast 避免双弹窗重叠
    showErrorMessage: false
  })
}

/**
 * 双因子登录二次校验
 * @param params twoFactorToken + code
 */
export function fetchTwoFactor(params: { twoFactorToken: string; code: string }) {
  return request.post<Api.Auth.LoginResponse>({
    url: '/api/auth/two-factor',
    data: params
  })
}

/** SM2 传输公钥（登录/改密/注册前取，用于前端加密密码；gmEnabled=false 时明文传输） */
export function fetchSm2PublicKey() {
  return request.get<{ gmEnabled: boolean; publicKey: string | null }>({
    url: '/api/auth/sm2-public-key'
  })
}

/**
 * 获取用户信息
 * @returns 用户信息
 */
export function fetchGetUserInfo() {
  return request.get<Api.Auth.UserInfo>({
    url: '/api/auth/info',
    // 身份初始化跨越快速导航，不能被路由切换的批量取消中断。
    skipCancel: true
  })
}

/** 自助注册（密码 SM2 传输，行为验证码防批量注册） */
export function fetchRegister(data: {
  username: string
  password: string
  nickname?: string
  phone?: string
  /** 行为验证码一次性令牌（config.enabled 时必带） */
  captchaToken?: string
}) {
  return request.post<null>({ url: '/api/auth/register', data })
}

/** 短信登录：发送验证码（开发回显 code） */
export function fetchSmsCode(phone: string, captchaToken?: string) {
  return request.post<{ code?: string }>({
    url: '/api/auth/sms-code',
    data: captchaToken ? { phone, captchaToken } : { phone }
  })
}

/** 短信登录：校验短信验证码换 token（行为验证码在发短信那一步，sms-code 场景）；带 tenantId 时按租户+手机号定位账号 */
export function fetchSmsLogin(data: { phone: string; code: string; tenantId?: string }) {
  return request.post<Api.Auth.LoginResponse>({
    url: '/api/auth/sms-login',
    data,
    showErrorMessage: false
  })
}

/** 社交登录：获取第三方授权跳转地址（state 落 Redis 防 CSRF，只能用来登录） */
export function fetchSocialRender(source: string) {
  return request.get<{ authorizeUrl: string }>({ url: `/api/auth/social/render/${source}` })
}

/** 绑定第三方账号：获取绑定专用的授权跳转地址（要求已登录，state 只认发起绑定的本人） */
export function fetchSocialBindRender(source: string) {
  return request.get<{ authorizeUrl: string }>({ url: `/api/auth/social/bind-render/${source}` })
}

/** 社交登录来源清单：已配置真实源 + mock 是否允许（登录页/个人中心据此渲染，无源整区隐藏） */
export function fetchSocialSources() {
  return request.get<{ sources: string[]; mockEnabled: boolean }>({
    url: '/api/auth/social/sources'
  })
}

/** 忘记密码：发送邮箱重置验证码（行为验证码防爆破；账号不存在也返回成功防枚举） */
export function fetchForgetCode(data: {
  username: string
  tenantId?: string
  /** 行为验证码一次性令牌（config.enabled 时必带） */
  captchaToken?: string
}) {
  return request.post<null>({ url: '/api/auth/forget-code', data })
}

/** 忘记密码：凭邮箱验证码重置密码（新密码 SM2 传输） */
export function fetchForgetReset(data: {
  username: string
  tenantId?: string
  code: string
  newPassword: string
}) {
  return request.post<null>({ url: '/api/auth/forget-reset', data })
}

/** 社交登录：只传 source+code+state，openId 由服务端换取（管理端未绑定会被拒） */
export function fetchSocialLogin(data: { source: string; code: string; state: string }) {
  return request.post<Api.Auth.LoginResponse>({ url: '/api/auth/social/login', data })
}

/** 社交账号绑定（需登录，服务端换 openId） */
export function fetchSocialBind(data: { source: string; code: string; state: string }) {
  return request.post<null>({ url: '/api/auth/social/bind', data })
}

/** 社交账号解绑（需登录） */
export function fetchSocialUnbind(source: string) {
  return request.del<null>({ url: `/api/auth/social/unbind/${source}` })
}
