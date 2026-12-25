
function verifySession(req, res, next) {
  const sessionToken = req.cookies?.backupguard_session

  if (!sessionToken) {
    return res.status(401).json({
      success: false,
      message: 'Authentication required'
    })
  }

  // ตรวจสอบ Session จริงจะเพิ่มหลังจากกำหนด
  // รูปแบบ Session และวิธีจัดเก็บฝั่ง Server แล้ว
  return res.status(501).json({
    success: false,
    message: 'Session verification is not configured yet'
  })
}

module.exports = verifySession
