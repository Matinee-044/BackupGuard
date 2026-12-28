
const axios = require('axios')

let accessToken = null
let tokenExpiresAt = 0
let tokenRequest = null

async function getAccessToken() {
  const now = Date.now()
  const buffer =
    Number(process.env.TOKEN_REFRESH_BUFFER || 300) * 1000

  // ใช้ Token เดิมถ้ายังไม่ใกล้หมดอายุ
  if (accessToken && now < tokenExpiresAt - buffer) {
    return accessToken
  }

  // ป้องกันการขอ Token ซ้ำพร้อมกัน
  if (tokenRequest) {
    return tokenRequest
  }

  tokenRequest = requestNewToken()

  try {
    return await tokenRequest
  } finally {
    tokenRequest = null
  }
}

async function requestNewToken() {
  const tokenUrl = process.env.TOKEN_URL
  const clientId = process.env.TOKEN_CLIENT_ID
  const clientSecret = process.env.TOKEN_CLIENT_SECRET

  if (!tokenUrl || !clientId || !clientSecret) {
    throw new Error('Token configuration is incomplete')
  }

  const params = new URLSearchParams()

  params.append('grant_type', 'client_credentials')
  params.append('client_id', clientId)
  params.append('client_secret', clientSecret)

  if (process.env.TOKEN_SCOPE) {
    params.append('scope', process.env.TOKEN_SCOPE)
  }

  try {
    const response = await axios.post(tokenUrl, params, {
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded'
      },
      timeout: 15000
    })

    const newToken = response.data?.access_token

    if (!newToken) {
      throw new Error('Token response is missing access_token')
    }

    const expiresIn = Number(response.data.expires_in || 28800)

    if (!Number.isFinite(expiresIn) || expiresIn <= 0) {
      throw new Error('Invalid token expiration')
    }

    accessToken = newToken
    tokenExpiresAt = Date.now() + expiresIn * 1000

    return accessToken
  } catch (error) {
    accessToken = null
    tokenExpiresAt = 0

    throw new Error(
      `Unable to obtain access token: ${error.response?.status || error.message}`,
      { cause: error }
    )
  }
}

function clearAccessToken() {
  accessToken = null
  tokenExpiresAt = 0
}

function getTokenStatus() {
  return {
    configured: Boolean(
      process.env.TOKEN_URL &&
      process.env.TOKEN_CLIENT_ID &&
      process.env.TOKEN_CLIENT_SECRET
    ),
    hasToken: Boolean(accessToken),
    expiresAt: tokenExpiresAt || null
  }
}

module.exports = {
  getAccessToken,
  clearAccessToken,
  getTokenStatus
}
