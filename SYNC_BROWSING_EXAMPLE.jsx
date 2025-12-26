/**
 * 同步浏览功能示例
 * 将此代码集成到 src/client/components/sftp/sftp-entry.jsx
 */

// ========== 1. 在 defaultState() 中添加状态 ==========
defaultState = () => {
  const def = this.props.config.showHiddenFilesOnSftpStart
  return Object.keys(typeMap).reduce((prev, k, i) => {
    Object.assign(prev, {
      // ... 现有代码 ...
      
      // 新增：同步浏览状态
      syncBrowsing: false,
      syncBrowsingBase: {
        local: '',
        remote: ''
      }
    })
    return prev
  }, {})
}

// ========== 2. 添加同步浏览方法 ==========

/**
 * 切换同步浏览模式
 */
toggleSyncBrowsing = () => {
  this.setState(prev => {
    const newSync = !prev.syncBrowsing
    
    // 如果开启同步，记录当前路径作为基准
    if (newSync) {
      return {
        syncBrowsing: true,
        syncBrowsingBase: {
          local: prev.localPath,
          remote: prev.remotePath
        }
      }
    }
    
    return {
      syncBrowsing: false
    }
  })
}

/**
 * 计算相对路径
 */
getRelativePath = (fullPath, basePath) => {
  if (!fullPath || !basePath) return ''
  
  // 确保路径格式一致
  const normalize = (p) => p.replace(/\\/g, '/').replace(/\/+$/, '')
  const full = normalize(fullPath)
  const base = normalize(basePath)
  
  if (full === base) return ''
  if (!full.startsWith(base)) return ''
  
  return full.substring(base.length).replace(/^\//, '')
}

/**
 * 同步远程路径（当本地路径改变时）
 */
syncRemotePath = () => {
  const { localPath, remotePath, syncBrowsingBase } = this.state
  
  // 计算本地路径相对于基准的变化
  const relativePath = this.getRelativePath(localPath, syncBrowsingBase.local)
  
  if (!relativePath) {
    // 如果回到基准路径，也回到远程基准
    if (remotePath !== syncBrowsingBase.remote) {
      this.setState({
        remotePath: syncBrowsingBase.remote,
        remotePathTemp: syncBrowsingBase.remote
      }, () => this.remoteList())
    }
    return
  }
  
  // 构建新的远程路径
  const newRemotePath = resolve(syncBrowsingBase.remote, relativePath)
  
  // 检查远程路径是否存在
  this.checkRemotePathExists(newRemotePath).then(exists => {
    if (exists && newRemotePath !== remotePath) {
      this.setState({
        remotePath: newRemotePath,
        remotePathTemp: newRemotePath
      }, () => this.remoteList())
    }
  })
}

/**
 * 同步本地路径（当远程路径改变时）
 */
syncLocalPath = () => {
  const { localPath, remotePath, syncBrowsingBase } = this.state
  
  // 计算远程路径相对于基准的变化
  const relativePath = this.getRelativePath(remotePath, syncBrowsingBase.remote)
  
  if (!relativePath) {
    if (localPath !== syncBrowsingBase.local) {
      this.setState({
        localPath: syncBrowsingBase.local,
        localPathTemp: syncBrowsingBase.local
      }, () => this.localList())
    }
    return
  }
  
  // 构建新的本地路径
  const newLocalPath = resolve(syncBrowsingBase.local, relativePath)
  
  // 检查本地路径是否存在
  this.checkLocalPathExists(newLocalPath).then(exists => {
    if (exists && newLocalPath !== localPath) {
      this.setState({
        localPath: newLocalPath,
        localPathTemp: newLocalPath
      }, () => this.localList())
    }
  })
}

/**
 * 检查远程路径是否存在
 */
checkRemotePathExists = async (path) => {
  if (!this.sftp) return false
  
  try {
    await this.sftp.stat(path)
    return true
  } catch (e) {
    return false
  }
}

/**
 * 检查本地路径是否存在
 */
checkLocalPathExists = async (path) => {
  try {
    await fs.stat(path)
    return true
  } catch (e) {
    return false
  }
}

// ========== 3. 在 componentDidUpdate 中添加同步逻辑 ==========
componentDidUpdate (prevProps, prevState) {
  // ... 现有代码 ...
  
  // 新增：同步浏览逻辑
  if (this.state.syncBrowsing) {
    // 本地路径改变时，同步远程路径
    if (prevState.localPath !== this.state.localPath) {
      this.syncRemotePath()
    }
    
    // 远程路径改变时，同步本地路径
    if (prevState.remotePath !== this.state.remotePath) {
      this.syncLocalPath()
    }
  }
}

// ========== 4. 在 UI 中添加同步浏览按钮 ==========
// 在 renderSection() 方法中，地址栏附近添加：

renderSyncBrowsingButton = () => {
  const { syncBrowsing } = this.state
  const icon = syncBrowsing ? '🔗' : '🔓'
  const text = syncBrowsing ? e('syncBrowsingOn') : e('syncBrowsingOff')
  const cls = classnames('sync-browsing-btn', {
    active: syncBrowsing
  })
  
  return (
    <button
      className={cls}
      onClick={this.toggleSyncBrowsing}
      title={text}
    >
      {icon} {text}
    </button>
  )
}

// 在 render() 中的适当位置添加：
// <div className="sftp-toolbar">
//   {this.renderSyncBrowsingButton()}
// </div>

// ========== 5. 添加样式 (在 sftp.styl 中) ==========
/*
.sync-browsing-btn
  padding 4px 12px
  border 1px solid #d9d9d9
  border-radius 4px
  background #fff
  cursor pointer
  transition all 0.3s
  
  &:hover
    border-color #40a9ff
    color #40a9ff
  
  &.active
    background #1890ff
    border-color #1890ff
    color #fff
    
    &:hover
      background #40a9ff
      border-color #40a9ff
*/

// ========== 6. 添加翻译 ==========
// 在语言文件中添加：
// {
//   "syncBrowsingOn": "同步浏览：开启",
//   "syncBrowsingOff": "同步浏览：关闭"
// }

export default {
  // 导出这些方法供参考
  toggleSyncBrowsing,
  syncRemotePath,
  syncLocalPath,
  getRelativePath,
  checkRemotePathExists,
  checkLocalPathExists
}
