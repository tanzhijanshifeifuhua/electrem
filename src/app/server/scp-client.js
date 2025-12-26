/**
 * SCP Client Implementation
 * 基于 SSH2 实现 SCP 协议的文件管理功能
 */

const { Client } = require('@electerm/ssh2')
const fs = require('fs')
const path = require('path')
const log = require('../common/log')

class SCPClient {
  constructor() {
    this.conn = null
    this.connected = false
    this.remoteOS = 'unix' // 默认假设是 Unix 系统
    this.remoteShell = 'bash' // 默认 shell 类型: bash, cmd, powershell
    this.remoteOSType = 'linux' // 具体系统类型: linux, darwin, windows
  }

  /**
   * 连接到远程服务器
   */
  async connect(config) {
    return new Promise((resolve, reject) => {
      this.conn = new Client()
      
      this.conn.on('ready', async () => {
        this.connected = true
        log.info('SCP client connected')
        
        // 检测远程系统类型
        try {
          await this.detectRemoteOS()
        } catch (err) {
          log.warn('Failed to detect remote OS, assuming Unix:', err.message)
          this.remoteOS = 'unix'
        }
        
        resolve(true)
      })
      
      this.conn.on('error', (err) => {
        log.error('SCP connection error:', err)
        reject(err)
      })
      
      this.conn.on('close', () => {
        this.connected = false
        log.info('SCP connection closed')
      })
      
      // 连接配置
      const connectConfig = {
        host: config.host,
        port: config.port || 22,
        username: config.username,
        readyTimeout: config.readyTimeout || 30000,
        keepaliveInterval: config.keepaliveInterval || 30000
      }
      
      // 认证方式
      if (config.privateKey) {
        connectConfig.privateKey = config.privateKey
        if (config.passphrase) {
          connectConfig.passphrase = config.passphrase
        }
      } else if (config.password) {
        connectConfig.password = config.password
      }
      
      // 代理配置
      if (config.proxy) {
        connectConfig.agent = config.proxy
      }
      
      this.conn.connect(connectConfig)
    })
  }

  /**
   * 检测远程操作系统类型和 Shell 类型
   */
  async detectRemoteOS() {
    // 1. 首先尝试检测 Unix/Linux/macOS
    try {
      const unameResult = await this.exec('uname -s')
      const unameLower = unameResult.toLowerCase().trim()
      
      if (unameLower.includes('linux')) {
        this.remoteOS = 'unix'
        this.remoteOSType = 'linux'
        this.remoteShell = 'bash'
        log.info('Detected Linux system with bash shell')
        return
      } else if (unameLower.includes('darwin')) {
        this.remoteOS = 'unix'
        this.remoteOSType = 'darwin'
        this.remoteShell = 'bash'
        log.info('Detected macOS (Darwin) system with bash shell')
        return
      } else if (unameLower.includes('freebsd') || unameLower.includes('openbsd') || unameLower.includes('netbsd')) {
        this.remoteOS = 'unix'
        this.remoteOSType = 'bsd'
        this.remoteShell = 'bash'
        log.info('Detected BSD system with bash shell')
        return
      }
    } catch (unameErr) {
      // uname 失败，可能是 Windows 系统
      log.debug('uname command failed, trying Windows detection')
    }
    
    // 2. 检测 Windows 系统和 Shell 类型
    try {
      // 尝试 PowerShell 特有命令
      const psResult = await this.exec('$PSVersionTable.PSVersion.Major')
      if (psResult && psResult.trim().match(/^\d+$/)) {
        this.remoteOS = 'windows'
        this.remoteOSType = 'windows'
        this.remoteShell = 'powershell'
        log.info(`Detected Windows system with PowerShell ${psResult.trim()}`)
        return
      }
    } catch (psErr) {
      log.debug('PowerShell detection failed, trying CMD')
    }
    
    // 3. 尝试 CMD
    try {
      const verResult = await this.exec('ver')
      if (verResult && verResult.toLowerCase().includes('windows')) {
        this.remoteOS = 'windows'
        this.remoteOSType = 'windows'
        this.remoteShell = 'cmd'
        log.info('Detected Windows system with CMD shell')
        return
      }
    } catch (verErr) {
      log.debug('CMD detection failed')
    }
    
    // 4. 默认假设为 Unix/Linux
    this.remoteOS = 'unix'
    this.remoteOSType = 'linux'
    this.remoteShell = 'bash'
    log.warn('Could not detect OS type, defaulting to Linux with bash')
  }

  /**
   * 执行远程命令
   */
  async exec(command) {
    if (!this.connected) {
      throw new Error('Not connected to server')
    }
    
    return new Promise((resolve, reject) => {
      this.conn.exec(command, (err, stream) => {
        if (err) {
          log.error('Command execution error:', err)
          return reject(err)
        }
        
        let stdout = ''
        let stderr = ''
        
        stream.on('data', (data) => {
          stdout += data.toString('utf8')
        })
        
        stream.stderr.on('data', (data) => {
          stderr += data.toString('utf8')
        })
        
        stream.on('close', (code, signal) => {
          if (code !== 0) {
            const error = new Error(stderr || `Command exited with code ${code}`)
            error.code = code
            error.stderr = stderr
            reject(error)
          } else {
            resolve(stdout)
          }
        })
      })
    })
  }

  /**
   * 列出目录内容
   * 使用 ls 命令（Unix）或 PowerShell（Windows）获取文件列表
   */
  async list(remotePath) {
    if (this.remoteOS === 'windows') {
      return this.listWindows(remotePath)
    } else {
      return this.listUnix(remotePath)
    }
  }

  /**
   * Unix/Linux 系统的目录列表
   */
  async listUnix(remotePath) {
    // 转义路径中的特殊字符
    const escapedPath = remotePath.replace(/'/g, "'\\''")
    
    // 使用 ls -la 获取详细信息
    // --time-style 确保时间格式统一
    const command = `ls -la --time-style='+%Y-%m-%d %H:%M:%S' '${escapedPath}' 2>&1`
    
    try {
      const output = await this.exec(command)
      return this.parseListOutput(output, remotePath)
    } catch (error) {
      // 如果是权限问题或目录不存在，返回空数组
      if (error.stderr && (error.stderr.includes('Permission denied') || error.stderr.includes('No such file'))) {
        throw new Error(`无法访问目录: ${remotePath}`)
      }
      throw error
    }
  }

  /**
   * Windows 系统的目录列表
   */
  async listWindows(remotePath) {
    if (this.remoteShell === 'powershell') {
      return this.listWindowsPowerShell(remotePath)
    } else {
      return this.listWindowsCMD(remotePath)
    }
  }

  /**
   * Windows CMD 的目录列表
   */
  async listWindowsCMD(remotePath) {
    // 使用 dir 命令（CMD）
    const command = `dir "${remotePath}" /A`
    
    try {
      const output = await this.exec(command)
      return this.parseWindowsDirOutput(output, remotePath)
    } catch (error) {
      throw new Error(`无法访问目录: ${remotePath} - ${error.message}`)
    }
  }

  /**
   * Windows PowerShell 的目录列表
   */
  async listWindowsPowerShell(remotePath) {
    // PowerShell 命令获取目录内容
    const psCommand = `Get-ChildItem -Path "${remotePath}" -Force | ForEach-Object { 
      [PSCustomObject]@{
        Name = $_.Name
        Length = if ($_.PSIsContainer) { 0 } else { $_.Length }
        LastWriteTime = $_.LastWriteTime.ToString('yyyy-MM-dd HH:mm:ss')
        IsDirectory = $_.PSIsContainer
      }
    } | ConvertTo-Json -Compress`
    
    try {
      const output = await this.exec(psCommand)
      return this.parseWindowsPowerShellOutput(output, remotePath)
    } catch (error) {
      throw new Error(`无法访问目录: ${remotePath} - ${error.message}`)
    }
  }

  /**
   * 解析 Windows PowerShell 输出
   */
  parseWindowsPowerShellOutput(output, basePath) {
    try {
      let items = JSON.parse(output)
      
      // 如果只有一个项目，PowerShell 返回对象而不是数组
      if (!Array.isArray(items)) {
        items = [items]
      }
      
      return items.map(item => {
        return {
          name: item.Name,
          size: item.Length || 0,
          modifyTime: new Date(item.LastWriteTime).getTime(),
          isDirectory: item.IsDirectory === true,
          isSymbolicLink: false,
          permissions: '',
          owner: '',
          group: '',
          path: basePath,
          linkTarget: null,
          mode: 0o644
        }
      })
    } catch (err) {
      log.error('Failed to parse PowerShell output:', err)
      return []
    }
  }

  /**
   * 解析 Windows dir 命令输出
   */
  parseWindowsDirOutput(output, basePath) {
    const lines = output.split('\n').filter(line => line.trim())
    const files = []
    
    // dir 输出格式:
    // 2024/01/01  12:00    <DIR>          folder
    // 2024/01/01  12:00             1,234 file.txt
    
    for (const line of lines) {
      const trimmed = line.trim()
      
      // 跳过标题行和空行
      if (!trimmed || trimmed.includes('Directory of') || 
          trimmed.includes('Volume') || trimmed.includes('bytes free') ||
          trimmed.match(/^\d+ File\(s\)/i) || trimmed.match(/^\d+ Dir\(s\)/i)) {
        continue
      }
      
      // 匹配日期时间格式
      // 2024/01/01  12:00    <DIR>          name
      // 2024/01/01  12:00             1,234 name
      const regex = /^(\d{4}\/\d{2}\/\d{2})\s+(\d{2}:\d{2})\s+(?:(<DIR>)|(\d[\d,]*)|)\s+(.+)$/
      const match = trimmed.match(regex)
      
      if (match) {
        const [, date, time, isDir, size, name] = match
        
        // 跳过 . 和 ..
        if (name === '.' || name === '..') continue
        
        const isDirectory = !!isDir
        const fileSize = size ? parseInt(size.replace(/,/g, ''), 10) : 0
        const modifyTime = new Date(`${date} ${time}`).getTime()
        
        files.push({
          name: name,
          size: fileSize,
          modifyTime: modifyTime,
          isDirectory: isDirectory,
          isSymbolicLink: false,
          permissions: '',
          owner: '',
          group: '',
          path: basePath,
          linkTarget: null,
          mode: 0o644
        })
      }
    }
    
    return files
  }

  /**
   * 解析 ls -la 命令的输出
   */
  parseListOutput(output, basePath) {
    const lines = output.split('\n').filter(line => line.trim())
    const files = []
    
    // 跳过第一行 (total xxx)
    for (let i = 1; i < lines.length; i++) {
      const line = lines[i].trim()
      if (!line) continue
      
      // 解析 ls -la 输出格式
      // drwxr-xr-x 2 user group 4096 2024-01-01 12:00:00 filename
      const regex = /^([drwxlst-]+)\s+(\d+)\s+(\S+)\s+(\S+)\s+(\d+)\s+(\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}:\d{2})\s+(.+)$/
      const match = line.match(regex)
      
      if (match) {
        const [, permissions, links, owner, group, size, modifyTime, name] = match
        
        // 跳过 . 和 ..
        if (name === '.' || name === '..') continue
        
        // 处理符号链接 (name -> target)
        let actualName = name
        let linkTarget = null
        if (name.includes(' -> ')) {
          const parts = name.split(' -> ')
          actualName = parts[0]
          linkTarget = parts[1]
        }
        
        files.push({
          name: actualName,
          size: parseInt(size, 10),
          modifyTime: new Date(modifyTime).getTime(),
          isDirectory: permissions.startsWith('d'),
          isSymbolicLink: permissions.startsWith('l'),
          permissions,
          owner,
          group,
          path: basePath,
          linkTarget,
          mode: this.permissionsToMode(permissions)
        })
      }
    }
    
    return files
  }

  /**
   * 将权限字符串转换为数字模式
   */
  permissionsToMode(permissions) {
    const perms = permissions.substring(1) // 去掉第一个字符 (d/l/-)
    let mode = 0
    
    // Owner
    if (perms[0] === 'r') mode += 400
    if (perms[1] === 'w') mode += 200
    if (perms[2] === 'x') mode += 100
    
    // Group
    if (perms[3] === 'r') mode += 40
    if (perms[4] === 'w') mode += 20
    if (perms[5] === 'x') mode += 10
    
    // Others
    if (perms[6] === 'r') mode += 4
    if (perms[7] === 'w') mode += 2
    if (perms[8] === 'x') mode += 1
    
    return mode
  }

  /**
   * 上传文件
   * 使用 SFTP 子系统进行文件传输
   */
  async upload(localPath, remotePath, options = {}) {
    if (!this.connected) {
      throw new Error('Not connected to server')
    }
    
    return new Promise((resolve, reject) => {
      this.conn.sftp((err, sftp) => {
        if (err) {
          log.error('SFTP error:', err)
          return reject(err)
        }
        
        const readStream = fs.createReadStream(localPath)
        const writeStream = sftp.createWriteStream(remotePath, {
          mode: options.mode || 0o644
        })
        
        let transferred = 0
        const stat = fs.statSync(localPath)
        const totalSize = stat.size
        
        readStream.on('data', (chunk) => {
          transferred += chunk.length
          if (options.onProgress) {
            options.onProgress(transferred, totalSize)
          }
        })
        
        readStream.on('error', (err) => {
          log.error('Read stream error:', err)
          reject(err)
        })
        
        writeStream.on('error', (err) => {
          log.error('Write stream error:', err)
          reject(err)
        })
        
        writeStream.on('close', () => {
          log.info('Upload completed:', remotePath)
          resolve({ transferred, totalSize })
        })
        
        readStream.pipe(writeStream)
      })
    })
  }

  /**
   * 下载文件
   */
  async download(remotePath, localPath, options = {}) {
    if (!this.connected) {
      throw new Error('Not connected to server')
    }
    
    return new Promise((resolve, reject) => {
      this.conn.sftp((err, sftp) => {
        if (err) {
          log.error('SFTP error:', err)
          return reject(err)
        }
        
        // 先获取文件大小
        sftp.stat(remotePath, (err, stats) => {
          if (err) {
            log.error('Stat error:', err)
            return reject(err)
          }
          
          const totalSize = stats.size
          let transferred = 0
          
          const readStream = sftp.createReadStream(remotePath)
          const writeStream = fs.createWriteStream(localPath)
          
          readStream.on('data', (chunk) => {
            transferred += chunk.length
            if (options.onProgress) {
              options.onProgress(transferred, totalSize)
            }
          })
          
          readStream.on('error', (err) => {
            log.error('Read stream error:', err)
            reject(err)
          })
          
          writeStream.on('error', (err) => {
            log.error('Write stream error:', err)
            reject(err)
          })
          
          writeStream.on('close', () => {
            log.info('Download completed:', localPath)
            resolve({ transferred, totalSize })
          })
          
          readStream.pipe(writeStream)
        })
      })
    })
  }

  /**
   * 删除文件
   */
  async deleteFile(remotePath) {
    if (this.remoteOS === 'windows') {
      const winPath = remotePath.replace(/\//g, '\\')
      if (this.remoteShell === 'powershell') {
        await this.exec(`Remove-Item -Path "${winPath}" -Force`)
      } else {
        await this.exec(`del /F /Q "${winPath}"`)
      }
    } else {
      const escapedPath = remotePath.replace(/'/g, "'\\''")
      await this.exec(`rm -f '${escapedPath}'`)
    }
    log.info('File deleted:', remotePath)
  }

  /**
   * 删除目录（递归）
   */
  async deleteDirectory(remotePath) {
    if (this.remoteOS === 'windows') {
      const winPath = remotePath.replace(/\//g, '\\')
      if (this.remoteShell === 'powershell') {
        await this.exec(`Remove-Item -Path "${winPath}" -Recurse -Force`)
      } else {
        await this.exec(`rmdir /S /Q "${winPath}"`)
      }
    } else {
      const escapedPath = remotePath.replace(/'/g, "'\\''")
      await this.exec(`rm -rf '${escapedPath}'`)
    }
    log.info('Directory deleted:', remotePath)
  }

  /**
   * 创建目录
   */
  async mkdir(remotePath) {
    if (this.remoteOS === 'windows') {
      const winPath = remotePath.replace(/\//g, '\\')
      if (this.remoteShell === 'powershell') {
        await this.exec(`New-Item -Path "${winPath}" -ItemType Directory -Force`)
      } else {
        await this.exec(`mkdir "${winPath}"`)
      }
    } else {
      const escapedPath = remotePath.replace(/'/g, "'\\''")
      await this.exec(`mkdir -p '${escapedPath}'`)
    }
    log.info('Directory created:', remotePath)
  }

  /**
   * 重命名/移动文件或目录
   */
  async rename(oldPath, newPath) {
    if (this.remoteOS === 'windows') {
      const winOldPath = oldPath.replace(/\//g, '\\')
      const winNewPath = newPath.replace(/\//g, '\\')
      if (this.remoteShell === 'powershell') {
        await this.exec(`Move-Item -Path "${winOldPath}" -Destination "${winNewPath}" -Force`)
      } else {
        await this.exec(`move /Y "${winOldPath}" "${winNewPath}"`)
      }
    } else {
      const escapedOld = oldPath.replace(/'/g, "'\\''")
      const escapedNew = newPath.replace(/'/g, "'\\''")
      await this.exec(`mv '${escapedOld}' '${escapedNew}'`)
    }
    log.info('Renamed:', oldPath, '->', newPath)
  }

  /**
   * 获取文件内容（用于编辑小文件）
   */
  async readFile(remotePath) {
    if (this.remoteOS === 'windows') {
      // Windows 路径需要使用反斜杠
      const winPath = remotePath.replace(/\//g, '\\')
      if (this.remoteShell === 'powershell') {
        const content = await this.exec(`Get-Content -Path "${winPath}" -Raw`)
        return content
      } else {
        const content = await this.exec(`type "${winPath}"`)
        return content
      }
    } else {
      const escapedPath = remotePath.replace(/'/g, "'\\''")
      const content = await this.exec(`cat '${escapedPath}'`)
      return content
    }
  }

  /**
   * 写入文件内容
   */
  async writeFile(remotePath, content) {
    if (this.remoteOS === 'windows') {
      const winPath = remotePath.replace(/\//g, '\\')
      if (this.remoteShell === 'powershell') {
        // PowerShell: 使用 Set-Content
        const base64Content = Buffer.from(content).toString('base64')
        await this.exec(`[System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String('${base64Content}')) | Set-Content -Path "${winPath}" -NoNewline`)
      } else {
        // CMD: 使用临时文件方式
        const tempFile = `${winPath}.tmp`
        const localTempFile = require('os').tmpdir() + '\\scp-temp-' + Date.now() + '.txt'
        require('fs').writeFileSync(localTempFile, content, 'utf8')
        await this.upload(localTempFile, tempFile)
        const winTempFile = tempFile.replace(/\//g, '\\')
        await this.exec(`move /Y "${winTempFile}" "${winPath}"`)
        require('fs').unlinkSync(localTempFile)
      }
    } else {
      const escapedPath = remotePath.replace(/'/g, "'\\''")
      // 使用 base64 编码避免特殊字符问题
      const base64Content = Buffer.from(content).toString('base64')
      await this.exec(`echo '${base64Content}' | base64 -d > '${escapedPath}'`)
    }
    log.info('File written:', remotePath)
  }

  /**
   * 获取磁盘使用情况
   */
  async getDiskUsage(remotePath = '/') {
    const escapedPath = remotePath.replace(/'/g, "'\\''")
    const output = await this.exec(`df -h '${escapedPath}'`)
    return output
  }

  /**
   * 获取文件/目录信息
   */
  async stat(remotePath) {
    const escapedPath = remotePath.replace(/'/g, "'\\''")
    const output = await this.exec(`stat -c '%s %Y %a %U %G' '${escapedPath}'`)
    const [size, mtime, mode, owner, group] = output.trim().split(' ')
    
    return {
      size: parseInt(size, 10),
      modifyTime: parseInt(mtime, 10) * 1000,
      mode: parseInt(mode, 8),
      owner,
      group
    }
  }

  /**
   * 断开连接
   */
  disconnect() {
    if (this.conn) {
      this.conn.end()
      this.conn = null
      this.connected = false
      log.info('SCP client disconnected')
    }
  }

  /**
   * 检查是否已连接
   */
  isConnected() {
    return this.connected
  }

  /**
   * 获取远程系统信息
   */
  getSystemInfo() {
    return {
      os: this.remoteOS,
      osType: this.remoteOSType,
      shell: this.remoteShell,
      description: this.getSystemDescription()
    }
  }

  /**
   * 获取系统描述
   */
  getSystemDescription() {
    const descriptions = {
      'linux-bash': 'Linux (Bash)',
      'darwin-bash': 'macOS (Bash)',
      'windows-cmd': 'Windows (CMD)',
      'windows-powershell': 'Windows (PowerShell)',
      'bsd-bash': 'BSD (Bash)'
    }
    const key = `${this.remoteOSType}-${this.remoteShell}`
    return descriptions[key] || `${this.remoteOSType} (${this.remoteShell})`
  }
}

module.exports = SCPClient
