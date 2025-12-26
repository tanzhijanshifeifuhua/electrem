/**
 * SCP session class
 * 使用 SCP 协议进行文件管理
 */
const { commonExtends } = require('./session-common.js')
const { TerminalBase } = require('./session-base.js')
const SCPClient = require('./scp-client')
const globalState = require('./global-state')
const log = require('../common/log')

class Scp extends TerminalBase {
  async connect(initOptions) {
    return this.remoteInitScp(initOptions)
  }

  async remoteInitScp(initOptions) {
    this.transfers = {}
    const terminalInst = globalState.getSession(initOptions.terminalId)
    
    if (!terminalInst) {
      throw new Error('Terminal instance not found')
    }

    // 创建 SCP 客户端
    this.scpClient = new SCPClient()
    
    // 使用终端实例的连接配置
    const config = {
      host: terminalInst.host || initOptions.host,
      port: terminalInst.port || initOptions.port || 22,
      username: terminalInst.username || initOptions.username,
      password: terminalInst.password || initOptions.password,
      privateKey: terminalInst.privateKey || initOptions.privateKey,
      passphrase: terminalInst.passphrase || initOptions.passphrase
    }

    try {
      await this.scpClient.connect(config)
      
      // 获取底层的 SFTP 对象用于文件传输
      // 这样 Transfer 类可以直接使用 SFTP 的底层方法
      await this.initSftpForTransfer()
      
      globalState.setSession(this.pid, this)
      log.info('SCP session initialized:', this.pid)
      return 'ok'
    } catch (err) {
      log.error('SCP connection failed:', err)
      throw err
    }
  }

  /**
   * 初始化 SFTP 用于文件传输
   * SCP 使用 SSH 命令进行文件管理，但使用 SFTP 进行实际的文件传输
   */
  async initSftpForTransfer() {
    return new Promise((resolve, reject) => {
      this.scpClient.conn.sftp((err, sftp) => {
        if (err) {
          log.error('SFTP init error:', err)
          return reject(err)
        }
        this.sftp = sftp
        log.info('SFTP initialized for file transfer')
        resolve()
      })
    })
  }

  kill() {
    const keys = Object.keys(this.transfers || {})
    for (const k of keys) {
      const jj = this.transfers[k]
      jj && jj.destroy && jj.destroy()
      delete this.transfers[k]
    }
    
    if (this.sftp) {
      this.sftp.end()
      delete this.sftp
    }
    
    if (this.scpClient) {
      this.scpClient.disconnect()
      delete this.scpClient
    }
    
    this.onEndConn()
  }

  /**
   * 获取主目录
   */
  async getHomeDir() {
    // 对于 Windows，返回用户目录
    const sysInfo = this.scpClient.getSystemInfo()
    if (sysInfo.osType === 'windows') {
      try {
        const result = await this.scpClient.exec('echo %USERPROFILE%')
        return result.trim()
      } catch (err) {
        return 'C:\\Users\\' + (this.scpClient.username || 'Administrator')
      }
    } else {
      // Unix/Linux/macOS
      try {
        const result = await this.scpClient.exec('echo $HOME')
        return result.trim()
      } catch (err) {
        return '/home/' + (this.scpClient.username || 'user')
      }
    }
  }

  /**
   * 列出目录
   */
  async list(remotePath) {
    const files = await this.scpClient.list(remotePath)
    
    // 转换为 SFTP 兼容的格式
    return files.map(file => {
      // 从权限字符串解析 rights
      const rights = this.parseRights(file.permissions)
      
      return {
        type: file.isDirectory ? 'd' : '-',
        name: file.name,
        size: file.size,
        modifyTime: file.modifyTime,
        accessTime: file.modifyTime, // SCP 没有 accessTime，使用 modifyTime
        mode: file.mode || 0o644,
        rights: rights,
        owner: file.owner || 0,
        group: file.group || 0
      }
    })
  }

  /**
   * 解析权限字符串为 rights 对象
   */
  parseRights(permissions) {
    if (!permissions || permissions.length < 10) {
      // 默认权限
      return {
        user: 'rw',
        group: 'r',
        other: 'r'
      }
    }
    
    // permissions 格式: drwxr-xr-x
    // 跳过第一个字符（文件类型）
    const perms = permissions.substring(1)
    
    return {
      user: perms.substring(0, 3).replace(/-/g, ''),
      group: perms.substring(3, 6).replace(/-/g, ''),
      other: perms.substring(6, 9).replace(/-/g, '')
    }
  }

  /**
   * 删除目录
   */
  async rmdir(remotePath) {
    return this.scpClient.deleteDirectory(remotePath)
  }

  /**
   * 删除文件
   */
  async rm(remotePath) {
    return this.scpClient.deleteFile(remotePath)
  }

  /**
   * 创建目录
   */
  async mkdir(remotePath) {
    return this.scpClient.mkdir(remotePath)
  }

  /**
   * 重命名/移动
   */
  async mv(oldPath, newPath) {
    return this.scpClient.rename(oldPath, newPath)
  }

  /**
   * rename 别名（SFTP 兼容）
   */
  async rename(oldPath, newPath) {
    return this.mv(oldPath, newPath)
  }

  /**
   * rmFolder 别名（SFTP 兼容）
   */
  async rmFolder(remotePath) {
    return this.rmdir(remotePath)
  }

  /**
   * realpath - 获取真实路径
   */
  async realpath(remotePath) {
    // SCP 不需要解析路径，直接返回
    return remotePath
  }

  /**
   * readlink - 读取符号链接
   */
  async readlink(remotePath) {
    // SCP 暂不支持符号链接，返回原路径
    return remotePath
  }

  /**
   * lstat - 获取文件信息（不跟随符号链接）
   */
  async lstat(remotePath) {
    return this.stat(remotePath)
  }

  /**
   * chmod - 修改文件权限
   */
  async chmod(remotePath, mode) {
    // SCP 通过 shell 命令修改权限
    const sysInfo = this.scpClient.getSystemInfo()
    if (sysInfo.osType === 'windows') {
      // Windows 不支持 chmod
      throw new Error('chmod not supported on Windows')
    } else {
      const modeStr = mode.toString(8)
      await this.scpClient.exec(`chmod ${modeStr} "${remotePath}"`)
      return true
    }
  }

  /**
   * touch - 创建空文件
   */
  async touch(remotePath) {
    const sysInfo = this.scpClient.getSystemInfo()
    if (sysInfo.osType === 'windows') {
      const winPath = remotePath.replace(/\//g, '\\')
      if (sysInfo.shell === 'powershell') {
        await this.scpClient.exec(`New-Item -Path "${winPath}" -ItemType File -Force`)
      } else {
        await this.scpClient.exec(`type nul > "${winPath}"`)
      }
    } else {
      await this.scpClient.exec(`touch "${remotePath}"`)
    }
    return true
  }

  /**
   * cp - 复制文件
   */
  async cp(from, to) {
    const sysInfo = this.scpClient.getSystemInfo()
    if (sysInfo.osType === 'windows') {
      const winFrom = from.replace(/\//g, '\\')
      const winTo = to.replace(/\//g, '\\')
      if (sysInfo.shell === 'powershell') {
        await this.scpClient.exec(`Copy-Item -Path "${winFrom}" -Destination "${winTo}" -Recurse -Force`)
      } else {
        await this.scpClient.exec(`xcopy "${winFrom}" "${winTo}" /E /I /Y`)
      }
    } else {
      await this.scpClient.exec(`cp -r "${from}" "${to}"`)
    }
    return true
  }

  /**
   * runExec - 执行远程命令
   */
  async runExec(cmd) {
    return this.scpClient.exec(cmd)
  }

  /**
   * getFolderSize - 获取文件夹大小
   */
  async getFolderSize(folderPath) {
    const sysInfo = this.scpClient.getSystemInfo()
    if (sysInfo.osType === 'windows') {
      // Windows 使用 PowerShell 或简化版本
      return '0 B\n0'
    } else {
      const result = await this.scpClient.exec(`du -sh "${folderPath}" && find "${folderPath}" -type f | wc -l`)
      return result
    }
  }

  /**
   * 上传文件
   */
  async upload(localPath, remotePath, options) {
    return this.scpClient.upload(localPath, remotePath, options)
  }

  /**
   * 下载文件
   */
  async download(remotePath, localPath, options) {
    return this.scpClient.download(remotePath, localPath, options)
  }

  /**
   * 读取文件内容
   */
  async readFile(remotePath) {
    return this.scpClient.readFile(remotePath)
  }

  /**
   * 写入文件内容
   */
  async writeFile(remotePath, content) {
    return this.scpClient.writeFile(remotePath, content)
  }

  /**
   * 获取文件信息
   */
  async stat(remotePath) {
    return this.scpClient.stat(remotePath)
  }

  /**
   * 获取系统信息
   */
  getSystemInfo() {
    return this.scpClient.getSystemInfo()
  }
}

commonExtends(Scp)

module.exports = Scp
