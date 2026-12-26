
const GRAPH_BASE_URL = 'https://graph.microsoft.com/v1.0';

const ALLOWED_EXTENSIONS = [
  '.sql',
  '.bak',
  '.zip',
  '.rar',
  '.7z',
  '.gz',
  '.dump',
];

let cachedToken = null;
let tokenExpiresAt = 0;

/**
 * ขอ Access Token จาก Microsoft Entra ID
 */
async function getAccessToken() {
  if (process.env.ONEDRIVE_ACCESS_TOKEN) {
    return process.env.ONEDRIVE_ACCESS_TOKEN;
  }

  if (cachedToken && Date.now() < tokenExpiresAt) {
    return cachedToken;
  }

  const tokenUrl = process.env.TOKEN_URL;
  const clientId = process.env.TOKEN_CLIENT_ID;
  const clientSecret = process.env.TOKEN_CLIENT_SECRET;

  const scope =
    process.env.TOKEN_SCOPE ||
    'https://graph.microsoft.com/.default';

  if (!tokenUrl || !clientId || !clientSecret) {
    throw new Error(
      'Missing TOKEN_URL, TOKEN_CLIENT_ID or TOKEN_CLIENT_SECRET'
    );
  }

  const body = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    scope,
    grant_type: 'client_credentials',
  });

  const response = await fetch(tokenUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body,
  });

  const result = await response.json();

  if (!response.ok) {
    throw new Error(
      `Token request failed (${response.status}): ${
        result.error_description ||
        result.error ||
        'Unknown error'
      }`
    );
  }

  if (!result.access_token) {
    throw new Error('Access token was not returned');
  }

  cachedToken = result.access_token;

  const expiresIn = Number(result.expires_in || 3600);

  tokenExpiresAt =
    Date.now() + Math.max(expiresIn - 300, 60) * 1000;

  return cachedToken;
}

/**
 * เรียก Microsoft Graph API
 */
async function graphRequest(url) {
  const token = await getAccessToken();

  const response = await fetch(url, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/json',
    },
  });

  const result = await response.json();

  if (!response.ok) {
    throw new Error(
      `Microsoft Graph API error (${response.status}): ${
        result.error?.message || JSON.stringify(result)
      }`
    );
  }

  return result;
}

/**
 * สร้าง URL สำหรับ OneDrive Folder
 */
function getFolderUrl(folderOverride, userOverride) {
  const user = String(userOverride || process.env.ONEDRIVE_USER || '').trim();
  const folder = String(folderOverride || process.env.ONEDRIVE_FOLDER || 'BACKUPSQL').replace(/^\/+|\/+$/g, '');

  if (!user) {
    throw new Error('Missing ONEDRIVE_USER in .env');
  }

  const userPath = encodeURIComponent(user);

  const folderPath = folder
    .split('/')
    .filter(Boolean)
    .map(encodeURIComponent)
    .join('/');

  return (
    `${GRAPH_BASE_URL}/users/${userPath}` +
    `/drive/root:/${folderPath}:`
  );
}

/**
 * ดึงรายการทั้งหมด รองรับ Pagination
 */
async function getAllPages(url) {
  const items = [];
  let nextUrl = url;

  while (nextUrl) {
    const result = await graphRequest(nextUrl);

    items.push(...(result.value || []));

    nextUrl = result['@odata.nextLink'] || null;
  }

  return items;
}

/**
 * ตรวจสอบโฟลเดอร์ OneDrive
 */
async function inspectOneDriveFolder(folderPath, userOverride) {
  const folderUrl = getFolderUrl(folderPath, userOverride);

  const folderInfo = await graphRequest(folderUrl);

  if (!folderInfo.folder) {
    throw new Error(
      'The specified OneDrive path is not a folder'
    );
  }

  const items = await getAllPages(
    `${folderUrl}/children`
  );

  return {
    connected: true,
    folderName: folderInfo.name,
    folderId: folderInfo.id,
    childCount: items.length,

    items: items.map((item) => ({
      id: item.id,
      name: item.name,
      type: item.folder ? 'FOLDER' : 'FILE',
      size: item.file ? Number(item.size || 0) : null,
      modifiedAt: item.lastModifiedDateTime || null,
    })),
  };
}

/**
 * อ่านไฟล์ Backup ทั้งหมด
 * รองรับโฟลเดอร์ย่อยทุกระดับ
 */
async function getOneDriveBackupFiles(folderPath, userOverride) {
  const user = String(userOverride || process.env.ONEDRIVE_USER || '').trim();

  if (!user) {
    throw new Error('Missing ONEDRIVE_USER in .env');
  }

  const userPath = encodeURIComponent(user);

  // ตรวจสอบโฟลเดอร์หลัก
  const folderInfo = await graphRequest(getFolderUrl(folderPath, user));

  if (!folderInfo.folder) {
    throw new Error(
      'The specified OneDrive path is not a folder'
    );
  }

  const backupFiles = [];
  const visitedFolders = new Set();
  const visitedFiles = new Set();

  /**
   * สร้าง URL เพื่ออ่านรายการภายใน Folder ID
   */
  function getChildrenUrl(folderId) {
    return (
      `${GRAPH_BASE_URL}/users/${userPath}/drive/items/` +
      `${encodeURIComponent(folderId)}/children`
    );
  }

  /**
   * อ่านโฟลเดอร์แบบ Recursive
   */
  async function scanFolder(folderId, currentPath) {
    if (visitedFolders.has(folderId)) {
      return;
    }

    visitedFolders.add(folderId);

    console.log(`Scanning folder: ${currentPath}`);

    const items = await getAllPages(
      getChildrenUrl(folderId)
    );

    for (const item of items) {
      const itemPath = `${currentPath}/${item.name}`;

      // ถ้าเป็นโฟลเดอร์ ให้เข้าไปอ่านต่อ
      if (item.folder) {
        await scanFolder(item.id, itemPath);
        continue;
      }

      // ข้ามรายการที่ไม่ใช่ไฟล์
      if (!item.file) {
        continue;
      }

      // ป้องกันข้อมูลซ้ำ
      if (visitedFiles.has(item.id)) {
        continue;
      }

      visitedFiles.add(item.id);

      const dotIndex = item.name.lastIndexOf('.');

      const extension =
        dotIndex >= 0
          ? item.name.substring(dotIndex).toLowerCase()
          : '';

      // เลือกเฉพาะไฟล์ Backup
      if (!ALLOWED_EXTENSIONS.includes(extension)) {
        continue;
      }

      backupFiles.push({
        id: item.id,
        name: item.name,
        relativePath: itemPath,
        size: Number(item.size || 0),
        modifiedAt: item.lastModifiedDateTime || null,
        extension,
        webUrl: item.webUrl || null,
        isBackupFile: true,
        source: 'ONEDRIVE',
      });
    }
  }

  await scanFolder(
    folderInfo.id,
    folderInfo.name
  );

  return backupFiles;
}

/**
 * ตรวจสอบการเชื่อมต่อและสรุปข้อมูล
 */
async function testOneDriveConnection(folderPath, userOverride) {
  const inspection = await inspectOneDriveFolder(folderPath, userOverride);

  const files = await getOneDriveBackupFiles(folderPath, userOverride);

  return {
    connected: true,
    source: 'OneDrive',
    folder: inspection.folderName,
    totalItems: inspection.childCount,
    totalFiles: files.length,

    totalSizeBytes: files.reduce(
      (total, file) => total + file.size,
      0
    ),

    files,
  };
}

module.exports = {
  getAccessToken,
  graphRequest,
  getOneDriveBackupFiles,
  inspectOneDriveFolder,
  testOneDriveConnection,
};
